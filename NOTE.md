# Spark PDC Notes

## Upgrades Done

- [x] Server identity
- [x] Live metrics
- [x] DB-backed session state
- [x] Heartbeat and reconnect handling
- [x] Cluster-aware message routing
- [x] Redis pub/sub for cluster messages

To get this to a 10/10 PDC project, you need to make the distributed systems part the main event, not just the transport layer.

Right now it is a strong real-time app, but the distributed computing part is still mostly one FastAPI server coordinating two WebRTC peers. That is good engineering, but not yet a standout PDC demo. To reach 10/10, the project should clearly demonstrate scaling, coordination, fault tolerance, and distributed state management.

## Biggest Upgrades

### 1. Split the backend into multiple services

- [ ] A signaling service
- [ ] A matchmaking service
- [ ] A presence service
- [ ] A metrics or monitoring service

Why: this shows real distributed architecture instead of one central coordinator.

### 2. Add shared distributed state

- [x] Use Redis, NATS, or Kafka for queues and pub/sub
- [x] Persist matchmaking state and online presence outside process memory

Why: now the system survives restarts and can scale horizontally.

### 3. Make matchmaking scalable and fault tolerant

- [ ] Partition users into shards
- [ ] Add leader election or distributed locking for match assignment
- [ ] Handle duplicate matches, retries, and stale sessions

Why: this demonstrates actual distributed coordination, not just in-memory pairing.

### 4. Add failure handling and recovery

- [x] Heartbeats between clients and server
- [x] Automatic cleanup of dead sessions
- [x] Reconnect and resume logic
- [ ] Multi-instance failover

Why: PDC projects score higher when they handle node failure cleanly.

### 5. Use real load balancing and horizontal scaling

- [ ] Run multiple backend instances
- [ ] Put a gateway or reverse proxy in front
- [ ] Route WebSocket sessions correctly

Why: this turns it into a system that visibly scales across nodes.

### 6. Add observability

- [x] Per-node metrics
- [x] Match latency
- [x] Queue length
- [x] Session success rate
- [x] Failure and retry counts

Why: a 10/10 project can explain and measure distributed behavior.

### 7. Make the distributed behavior visible in the UI

- [x] Show which server handled the match
- [ ] Show queue shards or region selection
- [x] Show latency and connection path
- [x] Show failover and reconnect events

Why: judges remember systems they can see working, not just read about.

### 8. Add a clear distributed systems story

- [ ] Multi-region matchmaking
- [ ] Geo-aware routing
- [ ] Consistency tradeoffs for presence
- [ ] At-least-once delivery or exactly-once-ish session handling

Why: a top score often comes from a clear systems narrative, not just raw features.

## Best Short Path To 10/10

- [x] Clients do peer-to-peer media.
- [ ] Edge gateway handles auth and routing.
- [ ] Matchmaker is horizontally scalable and uses Redis or NATS.
- [ ] Presence is replicated and fault-tolerant.
- [x] Sessions survive node failure.
- [x] Metrics prove concurrency, latency, and resilience.

That combination would make it feel like a real distributed system project, not just a voice chat app.

## How To Present It

If you are explaining it to a teacher or reviewer, say:

- [x] Clients communicate peer-to-peer for media.
- [ ] A distributed backend coordinates match assignment.
- [x] Shared infrastructure handles presence and session state.
- [ ] The system scales horizontally and survives node failures.
- [x] Metrics prove the distributed behavior.

## Final Takeaway

The project is already a good real-time system. To become a top-tier PDC project, the distributed part needs to be the main technical contribution, not just the transport layer.