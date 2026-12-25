# Talaqqā Firestore Security Spec

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs exclusively to `userId` (`ownerId == request.auth.uid && userId == request.auth.uid`).
2. No PII (`email`, `phone`, `address`) is stored in `/users/{userId}` or any subcollection.
3. Subcollection documents (`reviews`, `weakWords`) cannot exist without an existing parent `/users/{userId}` document owned by `request.auth.uid` (Master Gate).
4. `ownerId` and `createdAt` are immutable on update; `createdAt` and `updatedAt` must match `request.time`.
5. Every string and array enforces explicit `.size()` bounds; `pinnedSurahs` ≤ 114, `completedLessonIds` ≤ 60.
6. All writes require verified email (`request.auth.token.email_verified == true`).
7. All `allow list` queries strictly enforce `resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `get /users/userA`.
2. **Cross-user write**: User B attempts `set /users/userA` with `ownerId: "userB"`.
3. **Identity spoof on create**: User A attempts `create /users/userA` with `ownerId: "userB"`.
4. **Shadow field injection**: User A attempts `create /users/userA` adding `isAdmin: true`.
5. **Unverified email write**: User with `email_verified: false` attempts `update /users/userA`.
6. **Immutable field tampering**: User A attempts `update /users/userA` changing `ownerId` or `createdAt`.
7. **Forged timestamp**: User A attempts `create /users/userA` with client date instead of `serverTimestamp()`.
8. **ID poisoning**: User A attempts `create /users/userA/reviews/bad$$id!`.
9. **Oversized array**: User A attempts `update /users/userA` with `pinnedSurahs` length 200.
10. **Value poisoning**: User A attempts `update /users/userA` with `xp: "9999"` (string) or negative `-10`.
11. **Orphaned subcollection write**: User A attempts `create /users/userA/reviews/1_1` before `/users/userA` exists.
12. **Blanket list query**: User B attempts `list /users/userA/reviews`.

## 3. Family & Study Group Invariants
1. Group documents at `/groups/{groupId}` are keyed by a 6-character uppercase invite code (`^[A-Z0-9]{6}$`). `allow list` is disabled so groups cannot be enumerated.
2. Group membership links under `/users/{userId}/groups/{groupId}` are strictly owned by `userId` and require verified email.
3. Group member rows at `/groups/{groupId}/members/{userId}` expose only non-PII progress fields (`displayName`, `xp`, `streakDays`, `todayXp`, `versesPracticed`) — never email, phone, or address.
4. `allow get` and `allow list` on `/groups/{groupId}/members` require the caller to be a verified member of `groupId` (`isGroupMember(groupId)`), and list queries must constrain `resource.data.groupId == groupId`.
5. Only the member (`userId == request.auth.uid`) can create, update, or delete their own member progress row.

