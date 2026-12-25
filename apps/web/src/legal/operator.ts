// crosslah is a volunteer community project. The only detail the legal pages need is where to send requests
// (access, correction, withdrawing consent).
export const OPERATOR = {
  email: 'hello@crosslah.app', // the one address for privacy requests and everything else
  updated: '24 December 2026', // the Terms of Use
  privacyUpdated: '25 December 2026', // the Privacy Notice (v1.6.8: share pictures of a crossing under way)
};

export const contact = () => OPERATOR.email || '[privacy contact email]';
