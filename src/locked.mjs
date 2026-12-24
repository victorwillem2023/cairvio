/**
 * Whether opening a lock file with 'wx' failed only because another command holds it. Windows says EPERM or EACCES, not
 * EEXIST, for the moment in which the other one throws its lock away. A folder that really refuses gives the same answer,
 * so who waits for this has to throw the error itself once the time is over.
 */
export const isHeld = (err, platform = process.platform) => err?.code === 'EEXIST' || (platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EACCES'));
