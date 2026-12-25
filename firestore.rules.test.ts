/**
 * Firestore Security Rules Test Specification (Dirty Dozen)
 * Run with @firebase/rules-unit-testing against the Firestore emulator.
 */
export const DIRTY_DOZEN_CASES = [
  { name: '1. Cross-user read /users/userA as userB', expect: 'PERMISSION_DENIED' },
  { name: '2. Cross-user write /users/userA as userB', expect: 'PERMISSION_DENIED' },
  { name: '3. Identity spoof ownerId=userB on /users/userA', expect: 'PERMISSION_DENIED' },
  { name: '4. Shadow field injection (isAdmin: true)', expect: 'PERMISSION_DENIED' },
  { name: '5. Unverified email write', expect: 'PERMISSION_DENIED' },
  { name: '6. Mutating immutable ownerId or createdAt', expect: 'PERMISSION_DENIED' },
  { name: '7. Client-forged timestamp on createdAt/updatedAt', expect: 'PERMISSION_DENIED' },
  { name: '8. ID poisoning (reviews/bad$$id!)', expect: 'PERMISSION_DENIED' },
  { name: '9. Oversized pinnedSurahs array (> 114)', expect: 'PERMISSION_DENIED' },
  { name: '10. Value poisoning (xp: "9999" or -10)', expect: 'PERMISSION_DENIED' },
  { name: '11. Orphaned review write without parent /users/{uid}', expect: 'PERMISSION_DENIED' },
  { name: '12. Cross-user list query /users/userA/reviews as userB', expect: 'PERMISSION_DENIED' },
] as const;
