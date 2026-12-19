// Clearing an account's data off this device is not an edit to that account.
//
// Signing out, deleting the account, or a different account signing in wipes
// the person-owned slices in one CLEAR_USER_DATA dispatch (see
// sso/accountScope.purgeLocalUserData). The sync watchers turn every change to
// those slices into outbox ops, and without this they read the wipe as the
// user deleting each reminder and switching reminders off — ops that then
// reach the account at the next sign-in and delete its reminders on every
// device.
//
// The dispatch is synchronous and so is every store subscriber it notifies, so
// a flag held for exactly the length of the dispatch is seen by every watcher
// that runs because of it, and by nothing else.

let clearing = false;
let generation = 0;

/** Runs `clear` (which dispatches the wipe) with the boundary marked. */
export const clearingAccountData = (clear) => {
  clearing = true;
  generation += 1;
  try {
    return clear();
  } finally {
    clearing = false;
  }
};

/** True only inside `clearingAccountData`. */
export const isClearingAccountData = () => clearing;

/**
 * Which account's data the phone holds, as a number that changes at every
 * wipe. A sync reads it before it goes to the network and again when the
 * answer arrives: changed, the answer is for data that is no longer here — an
 * account signed out of mid-request — and putting it back would show that
 * account's data on a signed-out phone, or hand it to the next account.
 */
export const accountDataGeneration = () => generation;
