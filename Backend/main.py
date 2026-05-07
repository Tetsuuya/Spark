from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Optional, Any
import asyncio
from datetime import datetime, timedelta
import json
import os
import sqlite3
import threading
import uuid
from contextlib import suppress

try:
    import redis.asyncio as redis_async
except Exception:  # pragma: no cover - optional dependency
    redis_async = None


app = FastAPI(title="Spark - Anonymous Voice Chat Backend")
SERVER_INSTANCE_ID = os.getenv("SERVER_INSTANCE_ID", uuid.uuid4().hex[:8])
DB_PATH = os.getenv("SPARK_STATE_DB", os.path.join(os.path.dirname(__file__), "spark_state.db"))
SESSION_TIMEOUT_SECONDS = int(os.getenv("SESSION_TIMEOUT_SECONDS", "45"))
REDIS_URL = os.getenv("REDIS_URL", "").strip()

# CORS configuration - allow frontend origins
allowed_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, WebSocket] = {}
        self.total_connections = 0
        self.total_matches = 0
        self.total_heartbeats = 0
        self.redis_enabled = bool(REDIS_URL and redis_async)
        self.redis_client = None
        self.redis_channel = "spark:cluster-events"
        self.redis_listener_task: Optional[asyncio.Task] = None
        self._db_lock = threading.RLock()
        self._background_tasks: list[asyncio.Task] = []
        self._db = sqlite3.connect(DB_PATH, check_same_thread=False, isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._init_db()

    def _now(self) -> str:
        return datetime.now().isoformat()

    def _init_db(self):
        with self._db_lock:
            self._db.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    user_id TEXT PRIMARY KEY,
                    server_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    partner_id TEXT,
                    interests TEXT NOT NULL DEFAULT '[]',
                    gender_pref TEXT NOT NULL DEFAULT 'any',
                    user_gender TEXT NOT NULL DEFAULT '',
                    last_seen TEXT NOT NULL
                )
                """
            )
            self._db.execute(
                """
                CREATE TABLE IF NOT EXISTS outbox (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    target_server_id TEXT NOT NULL,
                    target_user_id TEXT NOT NULL,
                    message_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    delivered_at TEXT
                )
                """
            )
            self._db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_status_seen ON sessions(status, last_seen)")
            self._db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_server ON sessions(server_id)")
            self._db.execute("CREATE INDEX IF NOT EXISTS idx_outbox_delivery ON outbox(target_server_id, delivered_at, id)")

    def _execute(self, query: str, params: tuple = (), fetchone: bool = False, fetchall: bool = False):
        with self._db_lock:
            cursor = self._db.execute(query, params)
            if fetchone:
                row = cursor.fetchone()
                return dict(row) if row else None
            if fetchall:
                return [dict(row) for row in cursor.fetchall()]
            return None

    def _transaction(self):
        return self._db_lock

    def _load_json(self, value: Optional[str], default: Any):
        if not value:
            return default
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return default

    def _upsert_session(
        self,
        user_id: str,
        *,
        server_id: str,
        status: str,
        partner_id: Optional[str] = None,
        interests: Optional[list] = None,
        gender_pref: str = "any",
        user_gender: str = "",
        last_seen: Optional[str] = None,
    ):
        payload = (
            user_id,
            server_id,
            status,
            partner_id,
            json.dumps(interests or []),
            gender_pref,
            user_gender,
            last_seen or self._now(),
        )
        with self._db_lock:
            self._db.execute(
                """
                INSERT INTO sessions (user_id, server_id, status, partner_id, interests, gender_pref, user_gender, last_seen)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    server_id=excluded.server_id,
                    status=excluded.status,
                    partner_id=excluded.partner_id,
                    interests=excluded.interests,
                    gender_pref=excluded.gender_pref,
                    user_gender=excluded.user_gender,
                    last_seen=excluded.last_seen
                """,
                payload,
            )

    def _update_session_fields(self, user_id: str, **fields):
        if not fields:
            return
        set_parts = []
        params = []
        for key, value in fields.items():
            set_parts.append(f"{key} = ?")
            params.append(value)
        params.append(user_id)
        with self._db_lock:
            self._db.execute(f"UPDATE sessions SET {', '.join(set_parts)} WHERE user_id = ?", tuple(params))

    def _get_session(self, user_id: str) -> Optional[dict]:
        return self._execute("SELECT * FROM sessions WHERE user_id = ?", (user_id,), fetchone=True)

    def _get_active_server_ids(self) -> list[str]:
        rows = self._execute(
            "SELECT DISTINCT server_id FROM sessions WHERE status IN ('online', 'waiting', 'matched')",
            fetchall=True,
        )
        return [row["server_id"] for row in rows or [] if row.get("server_id")]

    def _enqueue_outbox(self, target_server_id: str, target_user_id: str, message: dict):
        with self._db_lock:
            self._db.execute(
                """
                INSERT INTO outbox (target_server_id, target_user_id, message_json, created_at, delivered_at)
                VALUES (?, ?, ?, ?, NULL)
                """,
                (target_server_id, target_user_id, json.dumps(message), self._now()),
            )

    async def _publish_cluster_event(self, event: dict):
        if not self.redis_enabled or not self.redis_client:
            return

        try:
            await self.redis_client.publish(self.redis_channel, json.dumps(event))
        except Exception as exc:
            print(f"Redis publish error: {exc}")

    async def _handle_cluster_event(self, event: dict):
        event_type = event.get("type")

        if event_type == "cluster_message":
            target_user_id = event.get("target_user_id")
            message = event.get("message") or {}
            if target_user_id in self.active_connections:
                try:
                    await self.active_connections[target_user_id].send_json(message)
                except Exception as exc:
                    print(f"Error delivering cluster message to {target_user_id}: {exc}")
            return

        if event_type == "broadcast_online_count":
            if event.get("origin_server_id") == SERVER_INSTANCE_ID:
                return

            message = {
                "type": "online_count",
                "count": int(event.get("count", 0)),
                "server_id": event.get("server_id", SERVER_INSTANCE_ID),
                "timestamp": event.get("timestamp", self._now()),
            }
            for user_id in list(self.active_connections.keys()):
                await self.send_to_user(user_id, message)

    async def _redis_subscribe_loop(self):
        if not self.redis_client:
            return

        pubsub = self.redis_client.pubsub()
        try:
            await pubsub.subscribe(self.redis_channel)
            while True:
                try:
                    message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                    if not message:
                        await asyncio.sleep(0.05)
                        continue

                    raw_data = message.get("data")
                    if isinstance(raw_data, bytes):
                        raw_data = raw_data.decode("utf-8")
                    if not raw_data:
                        continue

                    event = json.loads(raw_data)
                    await self._handle_cluster_event(event)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    print(f"Redis subscription error: {exc}")
                    await asyncio.sleep(1)
        finally:
            with suppress(Exception):
                await pubsub.unsubscribe(self.redis_channel)
            with suppress(Exception):
                await pubsub.close()

    async def _deliver_outbox_for_server(self, server_id: str):
        rows = self._execute(
            """
            SELECT id, target_user_id, message_json
            FROM outbox
            WHERE target_server_id = ? AND delivered_at IS NULL
            ORDER BY id ASC
            LIMIT 100
            """,
            (server_id,),
            fetchall=True,
        )

        if not rows:
            return

        for row in rows:
            message = self._load_json(row["message_json"], {})
            user_id = row["target_user_id"]
            websocket = self.active_connections.get(user_id)
            if websocket is None:
                continue

            try:
                await websocket.send_json(message)
            except Exception as exc:
                print(f"Error delivering outbox message to {user_id}: {exc}")
                continue

            with self._db_lock:
                self._db.execute("UPDATE outbox SET delivered_at = ? WHERE id = ?", (self._now(), row["id"]))

    async def start_background_tasks(self):
        if self._background_tasks:
            return

        if self.redis_enabled and not self.redis_client:
            try:
                self.redis_client = redis_async.from_url(REDIS_URL, decode_responses=False)
                await self.redis_client.ping()
                self.redis_listener_task = asyncio.create_task(self._redis_subscribe_loop())
            except Exception as exc:
                print(f"Redis disabled, falling back to local outbox: {exc}")
                self.redis_enabled = False
                self.redis_client = None
                self.redis_listener_task = None

        self._background_tasks = [
            asyncio.create_task(self._outbox_loop()),
            asyncio.create_task(self._cleanup_loop()),
        ]

    async def stop_background_tasks(self):
        for task in self._background_tasks:
            task.cancel()
        for task in self._background_tasks:
            with suppress(asyncio.CancelledError):
                await task
        self._background_tasks = []

        if self.redis_listener_task:
            self.redis_listener_task.cancel()
            with suppress(asyncio.CancelledError):
                await self.redis_listener_task
            self.redis_listener_task = None

        if self.redis_client:
            with suppress(Exception):
                await self.redis_client.close()
            self.redis_client = None

    async def _outbox_loop(self):
        while True:
            try:
                await self._deliver_outbox_for_server(SERVER_INSTANCE_ID)
                await asyncio.sleep(0.5)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                print(f"Outbox loop error: {exc}")
                await asyncio.sleep(1)

    async def _cleanup_loop(self):
        while True:
            try:
                await self.cleanup_stale_sessions()
                await asyncio.sleep(10)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                print(f"Cleanup loop error: {exc}")
                await asyncio.sleep(2)

    async def connect(self, user_id: str, websocket: WebSocket):
        """Register a new WebSocket connection"""
        await websocket.accept()
        self.active_connections[user_id] = websocket
        self.total_connections += 1
        session = self._get_session(user_id)
        status = session["status"] if session else "online"
        self._upsert_session(
            user_id,
            server_id=SERVER_INSTANCE_ID,
            status=status if status != "offline" else "online",
            partner_id=session.get("partner_id") if session else None,
            interests=self._load_json(session.get("interests") if session else None, []),
            gender_pref=session.get("gender_pref", "any") if session else "any",
            user_gender=session.get("user_gender", "") if session else "",
        )
        print(f"User {user_id} connected on {SERVER_INSTANCE_ID}. Total connections: {len(self.active_connections)}")

    def _clear_match(self, user_id: str, status: str = "online"):
        self._update_session_fields(user_id, partner_id=None, status=status, last_seen=self._now())

    async def heartbeat(self, user_id: str):
        self.total_heartbeats += 1
        session = self._get_session(user_id)
        if session:
            self._update_session_fields(user_id, last_seen=self._now(), server_id=SERVER_INSTANCE_ID)

    async def cleanup_stale_sessions(self):
        cutoff = datetime.now() - timedelta(seconds=SESSION_TIMEOUT_SECONDS)
        stale_rows = self._execute(
            """
            SELECT user_id, partner_id, server_id, status
            FROM sessions
            WHERE status IN ('online', 'waiting', 'matched') AND last_seen < ?
            """,
            (cutoff.isoformat(),),
            fetchall=True,
        )

        if not stale_rows:
            return

        for row in stale_rows:
            user_id = row["user_id"]
            partner_id = row.get("partner_id")
            self._update_session_fields(user_id, status="offline", partner_id=None, last_seen=self._now())
            self.active_connections.pop(user_id, None)

            if partner_id:
                partner = self._get_session(partner_id)
                if partner:
                    self._clear_match(partner_id, status="online")
                    self._enqueue_outbox(
                        partner["server_id"],
                        partner_id,
                        {
                            "type": "partner_disconnected",
                            "timestamp": self._now(),
                        },
                    )

        await self.broadcast_online_count()
        
    def disconnect(self, user_id: str):
        """Remove a user from all tracking structures"""
        self.active_connections.pop(user_id, None)
        session = self._get_session(user_id)
        partner_id = session.get("partner_id") if session else None

        self._update_session_fields(user_id, status="offline", partner_id=None, last_seen=self._now())

        if partner_id:
            partner = self._get_session(partner_id)
            if partner:
                self._clear_match(partner_id, status="online")
                self._enqueue_outbox(
                    partner["server_id"],
                    partner_id,
                    {
                        "type": "partner_disconnected",
                        "timestamp": self._now(),
                    },
                )

        print(f"User {user_id} disconnected. Total connections: {len(self.active_connections)}")
        return partner_id
        
    async def find_match(self, user_id: str, interests: list = None, gender_pref: str = "any", user_gender: str = ""):
        """Find a compatible partner for the user based on interests and gender preference"""
        interests = interests or []
        self._upsert_session(
            user_id,
            server_id=SERVER_INSTANCE_ID,
            status="waiting",
            partner_id=None,
            interests=interests,
            gender_pref=gender_pref,
            user_gender=user_gender,
        )

        best_match = None
        best_score = 0

        with self._transaction():
            self._db.execute("BEGIN IMMEDIATE")
            candidates = self._db.execute(
                """
                SELECT user_id, interests, gender_pref, user_gender, server_id
                FROM sessions
                WHERE status = 'waiting' AND user_id != ?
                ORDER BY last_seen ASC
                """,
                (user_id,),
            ).fetchall()

            for candidate in candidates:
                waiting_id = candidate["user_id"]
                waiting_interests = self._load_json(candidate["interests"], [])
                waiting_gender_pref = candidate["gender_pref"] or "any"
                waiting_user_gender = candidate["user_gender"] or ""

                gender_compatible = True
                if gender_pref != "any" and waiting_user_gender and gender_pref != waiting_user_gender:
                    gender_compatible = False
                if waiting_gender_pref != "any" and user_gender and waiting_gender_pref != user_gender:
                    gender_compatible = False
                if not gender_compatible:
                    continue

                score = 0
                if interests and waiting_interests:
                    score = len(set(interests) & set(waiting_interests))

                if score > best_score or (score == 0 and best_match is None):
                    best_match = waiting_id
                    best_score = score

            if best_match:
                partner = self._get_session(best_match)
                if not partner or partner.get("status") != "waiting":
                    self._db.execute("COMMIT")
                    return None

                now = self._now()
                self._db.execute(
                    "UPDATE sessions SET status = 'matched', partner_id = ?, last_seen = ? WHERE user_id = ?",
                    (best_match, now, user_id),
                )
                self._db.execute(
                    "UPDATE sessions SET status = 'matched', partner_id = ?, last_seen = ? WHERE user_id = ?",
                    (user_id, now, best_match),
                )
                self.total_matches += 1
                self._db.execute("COMMIT")

                user_session = self._get_session(user_id)
                partner = self._get_session(best_match)
                if user_session and partner:
                    self._enqueue_outbox(
                        user_session["server_id"],
                        user_id,
                        {
                            "type": "match_found",
                            "partner_id": best_match,
                            "is_initiator": True,
                            "server_id": SERVER_INSTANCE_ID,
                            "timestamp": self._now(),
                        },
                    )
                    self._enqueue_outbox(
                        partner["server_id"],
                        best_match,
                        {
                            "type": "match_found",
                            "partner_id": user_id,
                            "is_initiator": False,
                            "server_id": SERVER_INSTANCE_ID,
                            "timestamp": self._now(),
                        },
                    )
                return best_match

            self._db.execute("COMMIT")

        self._upsert_session(
            user_id,
            server_id=SERVER_INSTANCE_ID,
            status="waiting",
            partner_id=None,
            interests=interests,
            gender_pref=gender_pref,
            user_gender=user_gender,
        )
        return None
            
    async def send_to_user(self, user_id: str, message: dict):
        """Send a message to a specific user"""
        session = self._get_session(user_id)
        if not session:
            return

        target_server_id = session.get("server_id") or SERVER_INSTANCE_ID
        if target_server_id == SERVER_INSTANCE_ID and user_id in self.active_connections:
            try:
                await self.active_connections[user_id].send_json(message)
                return
            except Exception as e:
                print(f"Error sending to {user_id}: {e}")

        if self.redis_enabled and self.redis_client:
            await self._publish_cluster_event({
                "type": "cluster_message",
                "target_user_id": user_id,
                "message": message,
                "origin_server_id": SERVER_INSTANCE_ID,
                "timestamp": self._now(),
            })
            return

        self._enqueue_outbox(target_server_id, user_id, message)

    async def heartbeat_ack(self, user_id: str, client_sent_at: Optional[int] = None):
        await self.send_to_user(
            user_id,
            {
                "type": "heartbeat_ack",
                "server_id": SERVER_INSTANCE_ID,
                "client_sent_at": client_sent_at,
                "metrics": self.get_metrics(),
                "timestamp": self._now(),
            },
        )
                
    async def notify_partner_disconnected(self, partner_id: str):
        """Notify a user that their partner disconnected"""
        partner = self._get_session(partner_id)
        if partner:
            self._clear_match(partner_id, status="online")
            self._enqueue_outbox(
                partner["server_id"],
                partner_id,
                {
                    "type": "partner_disconnected",
                    "server_id": SERVER_INSTANCE_ID,
                    "timestamp": self._now(),
                },
            )
            
    async def broadcast_online_count(self):
        """Broadcast the current online user count to all connected users"""
        count = self.get_online_count()
        message = {
            "type": "online_count",
            "count": count,
            "server_id": SERVER_INSTANCE_ID,
            "timestamp": self._now(),
        }
        if self.redis_enabled and self.redis_client:
            for user_id in list(self.active_connections.keys()):
                await self.active_connections[user_id].send_json(message)
            await self._publish_cluster_event({
                "type": "broadcast_online_count",
                "count": count,
                "server_id": SERVER_INSTANCE_ID,
                "origin_server_id": SERVER_INSTANCE_ID,
                "timestamp": message["timestamp"],
            })
            return

        rows = self._execute(
            "SELECT user_id, server_id FROM sessions WHERE status IN ('online', 'waiting', 'matched')",
            fetchall=True,
        ) or []
        for row in rows:
            self._enqueue_outbox(row.get("server_id") or SERVER_INSTANCE_ID, row["user_id"], message)
            
    def get_online_count(self) -> int:
        """Get the current number of online users"""
        row = self._execute(
            "SELECT COUNT(*) AS count FROM sessions WHERE status IN ('online', 'waiting', 'matched')",
            fetchone=True,
        )
        return int(row["count"] if row else 0)

    def get_metrics(self) -> dict:
        """Get server-side metrics for observability"""
        counts = self._execute(
            """
            SELECT
                SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) AS online,
                SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END) AS waiting,
                SUM(CASE WHEN status = 'matched' THEN 1 ELSE 0 END) AS matched,
                SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) AS offline
            FROM sessions
            """,
            fetchone=True,
        ) or {}
        return {
            "server_id": SERVER_INSTANCE_ID,
            "redis_enabled": self.redis_enabled,
            "active_connections": len(self.active_connections),
            "waiting_queue": int(counts.get("waiting") or 0),
            "active_matches": int((counts.get("matched") or 0) // 2),
            "total_connections": self.total_connections,
            "total_matches": self.total_matches,
            "total_heartbeats": self.total_heartbeats,
            "online_count": int((counts.get("online") or 0) + (counts.get("waiting") or 0) + (counts.get("matched") or 0)),
            "offline_count": int(counts.get("offline") or 0),
            "db_path": DB_PATH,
            "timestamp": datetime.now().isoformat(),
        }

    async def skip_and_rematch(self, user_id: str, interests: list, gender_pref: str, user_gender: str):
        session = self._get_session(user_id)
        if session and session.get("partner_id"):
            await self.notify_partner_disconnected(session["partner_id"])
        self._clear_match(user_id, status="waiting")
        return await self.find_match(user_id, interests, gender_pref, user_gender)


manager = ConnectionManager()


@app.get("/")
async def root():
    return {
        "app": "Spark - Anonymous Voice Chat",
        "status": "running",
        "server_id": SERVER_INSTANCE_ID,
        "active_connections": len(manager.active_connections),
        "waiting_queue": manager.get_metrics()["waiting_queue"],
        "active_matches": manager.get_metrics()["active_matches"],
        "total_connections": manager.total_connections,
        "total_matches": manager.total_matches,
        "total_heartbeats": manager.total_heartbeats,
    }


@app.get("/metrics")
async def metrics():
    return manager.get_metrics()


@app.on_event("startup")
async def startup_event():
    await manager.start_background_tasks()


@app.on_event("shutdown")
async def shutdown_event():
    await manager.stop_background_tasks()


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    """WebSocket endpoint for real-time signaling"""
    await manager.connect(user_id, websocket)
    
    try:
        # Send connection confirmation
        await websocket.send_json({
            "type": "connected",
            "user_id": user_id,
            "server_id": SERVER_INSTANCE_ID,
            "timestamp": datetime.now().isoformat()
        })
        
        # Send initial online count
        await websocket.send_json({
            "type": "online_count",
            "count": manager.get_online_count(),
            "server_id": SERVER_INSTANCE_ID,
            "timestamp": datetime.now().isoformat()
        })

        await websocket.send_json({
            "type": "server_info",
            "server_id": SERVER_INSTANCE_ID,
            "redis_enabled": manager.redis_enabled,
            "metrics": manager.get_metrics(),
            "timestamp": datetime.now().isoformat()
        })
        
        # Broadcast updated count to all users
        await manager.broadcast_online_count()
        
        # Main message loop
        while True:
            data = await websocket.receive_text()
            message = json.loads(data)
            message_type = message.get("type")
            
            print(f"Received from {user_id}: {message_type}")

            manager._update_session_fields(user_id, last_seen=manager._now(), server_id=SERVER_INSTANCE_ID)
            
            if message_type == "find_match":
                # User wants to find a new partner
                interests = message.get("interests", [])
                gender_pref = message.get("gender_pref", "any")
                user_gender = message.get("user_gender", "")
                
                partner_id = await manager.find_match(user_id, interests, gender_pref, user_gender)
                if not partner_id:
                    # No match yet - user added to queue
                    await manager.send_to_user(user_id, {
                        "type": "waiting",
                        "message": "Looking for a partner...",
                        "server_id": SERVER_INSTANCE_ID,
                        "timestamp": datetime.now().isoformat()
                    })
                    
            elif message_type == "skip":
                # User wants to skip current partner
                interests = message.get("interests", [])
                gender_pref = message.get("gender_pref", "any")
                user_gender = message.get("user_gender", "")
                new_partner = await manager.skip_and_rematch(user_id, interests, gender_pref, user_gender)
                if not new_partner:
                    await manager.send_to_user(user_id, {
                        "type": "waiting",
                        "message": "Looking for a new partner...",
                        "server_id": SERVER_INSTANCE_ID,
                        "timestamp": datetime.now().isoformat()
                    })
                        
            elif message_type == "heartbeat":
                await manager.heartbeat(user_id)
                await manager.heartbeat_ack(user_id, message.get("client_sent_at"))
                        
            elif message_type in ["offer", "answer", "ice_candidate"]:
                # WebRTC signaling messages - forward to partner
                session = manager._get_session(user_id)
                partner_id = session.get("partner_id") if session else None
                if partner_id:
                    await manager.send_to_user(partner_id, {
                        "type": message_type,
                        "from": user_id,
                        "data": message.get("data"),
                        "server_id": SERVER_INSTANCE_ID,
                        "timestamp": datetime.now().isoformat()
                    })
                    
            elif message_type == "chat_message":
                # Chat message - forward to partner
                session = manager._get_session(user_id)
                partner_id = session.get("partner_id") if session else None
                if partner_id:
                    await manager.send_to_user(partner_id, {
                        "type": "chat_message",
                        "from": user_id,
                        "message": message.get("message"),
                        "server_id": SERVER_INSTANCE_ID,
                        "timestamp": datetime.now().isoformat()
                    })
                    
    except WebSocketDisconnect:
        print(f"User {user_id} disconnected")
        manager.disconnect(user_id)
        await manager.broadcast_online_count()
    except Exception as e:
        print(f"Error in WebSocket for {user_id}: {e}")
        manager.disconnect(user_id)
        await manager.broadcast_online_count()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
