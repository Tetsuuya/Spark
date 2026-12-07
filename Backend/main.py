from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Set, Optional
import json
import uuid
import asyncio
from datetime import datetime
import os

app = FastAPI(title="Spark - Anonymous Voice Chat Backend")

# CORS configuration - allow frontend origins
allowed_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


MAX_INTERESTS = 8
MAX_INTEREST_LENGTH = 24


def clean_interests(interests) -> list:
    """Normalize interests so that "Film" and "film " match"""
    if not isinstance(interests, list):
        return []
    cleaned = [str(interest).strip().lower()[:MAX_INTEREST_LENGTH] for interest in interests[:MAX_INTERESTS]]
    return [interest for interest in cleaned if interest]


class ConnectionManager:
    def __init__(self):
        # Active WebSocket connections: {user_id: websocket}
        self.active_connections: Dict[str, WebSocket] = {}
        # Users waiting for a match with their preferences: {user_id: {"interests": [...], "gender_pref": "..."}}
        self.waiting_queue: Dict[str, dict] = {}
        # Current matches: {user_id: partner_id}
        self.matches: Dict[str, str] = {}
        
    async def connect(self, user_id: str, websocket: WebSocket):
        """Register a new WebSocket connection"""
        await websocket.accept()
        self.active_connections[user_id] = websocket
        print(f"User {user_id} connected. Total connections: {len(self.active_connections)}")
        
    def disconnect(self, user_id: str):
        """Remove a user from all tracking structures"""
        if user_id in self.active_connections:
            del self.active_connections[user_id]
        if user_id in self.waiting_queue:
            del self.waiting_queue[user_id]
        if user_id in self.matches:
            partner_id = self.matches[user_id]
            del self.matches[user_id]
            if partner_id in self.matches:
                del self.matches[partner_id]
            return partner_id
        print(f"User {user_id} disconnected. Total connections: {len(self.active_connections)}")
        return None
        
    def find_match(self, user_id: str, interests: list, gender_pref: str = "any", user_gender: str = ""):
        """Find a compatible partner. Returns (partner_id, shared_interests), or (None, []) after queueing the user"""
        self.waiting_queue.pop(user_id, None)

        best_match = None
        best_shared = []

        for waiting_id, waiting in self.waiting_queue.items():
            if waiting_id in self.matches:
                continue

            # Both people's gender preferences have to fit
            if gender_pref != "any" and waiting["user_gender"] and gender_pref != waiting["user_gender"]:
                continue
            if waiting["gender_pref"] != "any" and user_gender and waiting["gender_pref"] != user_gender:
                continue

            # Prefer whoever shares the most interests, then whoever has waited longest
            shared = [interest for interest in interests if interest in waiting["interests"]]
            if best_match is None or len(shared) > len(best_shared):
                best_match = waiting_id
                best_shared = shared

        if best_match is None:
            self.waiting_queue[user_id] = {
                "interests": interests,
                "gender_pref": gender_pref,
                "user_gender": user_gender
            }
            return None, []

        del self.waiting_queue[best_match]
        self.matches[user_id] = best_match
        self.matches[best_match] = user_id
        return best_match, best_shared

    async def leave_partner(self, user_id: str):
        """End the user's current match, if any, and tell the partner"""
        partner_id = self.matches.pop(user_id, None)
        if partner_id:
            await self.notify_partner_disconnected(partner_id)

    async def search(self, user_id: str, message: dict):
        """Match the user with someone, or put them in the queue"""
        await self.leave_partner(user_id)

        partner_id, shared_interests = self.find_match(
            user_id,
            clean_interests(message.get("interests")),
            message.get("gender_pref", "any"),
            message.get("user_gender", "")
        )

        if not partner_id:
            await self.send_to_user(user_id, {
                "type": "waiting",
                "message": "Looking for a partner...",
                "timestamp": datetime.now().isoformat()
            })
            return

        # Partner IDs stay on the server: an ID is all it takes to connect as that user
        for recipient, is_initiator in ((user_id, True), (partner_id, False)):
            await self.send_to_user(recipient, {
                "type": "match_found",
                "is_initiator": is_initiator,
                "shared_interests": shared_interests,
                "timestamp": datetime.now().isoformat()
            })

    def log_report(self, user_id: str):
        """Log that a user reported their partner. Nothing that was said is kept"""
        partner_id = self.matches.get(user_id)
        if partner_id:
            print(f"REPORT {datetime.now().isoformat()}: {user_id} reported {partner_id}", flush=True)

    async def send_to_user(self, user_id: str, message: dict):
        """Send a message to a specific user"""
        if user_id in self.active_connections:
            try:
                await self.active_connections[user_id].send_json(message)
            except Exception as e:
                print(f"Error sending to {user_id}: {e}")
                
    async def notify_partner_disconnected(self, partner_id: str):
        """Notify a user that their partner disconnected"""
        await self.send_to_user(partner_id, {
            "type": "partner_disconnected",
            "timestamp": datetime.now().isoformat()
        })
        # Remove partner from matches
        if partner_id in self.matches:
            del self.matches[partner_id]
            
    async def broadcast_online_count(self):
        """Broadcast the current online user count to all connected users"""
        count = len(self.active_connections)
        message = {
            "type": "online_count",
            "count": count,
            "timestamp": datetime.now().isoformat()
        }
        # Send to all connected users
        for user_id in list(self.active_connections.keys()):
            await self.send_to_user(user_id, message)
            
    def get_online_count(self) -> int:
        """Get the current number of online users"""
        return len(self.active_connections)


manager = ConnectionManager()


@app.get("/")
async def root():
    return {
        "app": "Spark - Anonymous Voice Chat",
        "status": "running",
        "active_connections": len(manager.active_connections),
        "waiting_queue": len(manager.waiting_queue),
        "active_matches": len(manager.matches) // 2
    }


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    """WebSocket endpoint for real-time signaling"""
    await manager.connect(user_id, websocket)
    
    try:
        # Send connection confirmation
        await websocket.send_json({
            "type": "connected",
            "user_id": user_id,
            "timestamp": datetime.now().isoformat()
        })
        
        # Send initial online count
        await websocket.send_json({
            "type": "online_count",
            "count": manager.get_online_count(),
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
            
            if message_type in ["find_match", "skip"]:
                # Find a partner, leaving the current one first
                await manager.search(user_id, message)

            elif message_type == "report":
                manager.log_report(user_id)

            elif message_type in ["offer", "answer", "ice_candidate"]:
                # WebRTC signaling messages - forward to partner
                if user_id in manager.matches:
                    partner_id = manager.matches[user_id]
                    await manager.send_to_user(partner_id, {
                        "type": message_type,
                        "data": message.get("data"),
                        "timestamp": datetime.now().isoformat()
                    })
                    
            elif message_type == "chat_message":
                # Chat message - forward to partner
                if user_id in manager.matches:
                    partner_id = manager.matches[user_id]
                    await manager.send_to_user(partner_id, {
                        "type": "chat_message",
                        "message": message.get("message"),
                        "timestamp": datetime.now().isoformat()
                    })
                    
    except WebSocketDisconnect:
        print(f"User {user_id} disconnected")
        partner_id = manager.disconnect(user_id)
        if partner_id:
            await manager.notify_partner_disconnected(partner_id)
        # Broadcast updated online count
        await manager.broadcast_online_count()
    except Exception as e:
        print(f"Error in WebSocket for {user_id}: {e}")
        partner_id = manager.disconnect(user_id)
        if partner_id:
            await manager.notify_partner_disconnected(partner_id)
        # Broadcast updated online count
        await manager.broadcast_online_count()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
