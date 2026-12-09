# SEDS Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` belongs strictly to the authenticated, email-verified user matching `request.auth.uid == userId`.
2. Every document in `/users/{userId}/protectedPeople/{personId}` requires the parent `/users/{userId}` document to exist, requires `ownerId == request.auth.uid`, bounds `defaultContacts` to `<= 10`, and validates all field types and string lengths.
3. Every document in `/users/{userId}/alerts/{alertId}` requires the parent `/users/{userId}` document to exist, requires `ownerId == request.auth.uid`, bounds `contactsNotified <= 10` and `hopPath <= 4`, locks `deliveryStatus` once it reaches `'DELIVERED'`, and validates server timestamps (`request.time`).
4. Cross-user reads (`get` and `list`) are denied on all user, protectedPeople, and alerts documents to protect PII (`email`, emergency contact phone numbers, GPS coordinates).

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/u1`: must return `PERMISSION_DENIED`.
2. Cross-user read of `/users/u1` while signed in as `u2`: must return `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) writing `/users/u1`: must return `PERMISSION_DENIED`.
4. Shadow field injection on `/users/u1` (`{ uid, displayName, email, isAdmin: true, createdAt, updatedAt }`): must return `PERMISSION_DENIED`.
5. Oversized document ID (`> 128` chars or containing invalid symbols) on `/users/u1/protectedPeople/{badId}`: must return `PERMISSION_DENIED`.
6. Owner spoofing (`ownerId: 'u2'`) when `u1` creates `/users/u1/protectedPeople/p1`: must return `PERMISSION_DENIED`.
7. Client-forged timestamp (`createdAt: '2020-01-01'`) instead of `request.time`: must return `PERMISSION_DENIED`.
8. Unbounded contacts array (`defaultContacts.length === 15` > 10): must return `PERMISSION_DENIED`.
9. Updating immutable `ownerId` or `createdAt` on `/users/u1/alerts/a1`: must return `PERMISSION_DENIED`.
10. Modifying `deliveryStatus` after terminal `'DELIVERED'` state on `/users/u1/alerts/a1`: must return `PERMISSION_DENIED`.
11. Invalid `deliveryStatus` enum (`'HACKED'`) on alert creation: must return `PERMISSION_DENIED`.
12. Collection-group / cross-user `list` query without matching `ownerId == request.auth.uid`: must return `PERMISSION_DENIED`.
