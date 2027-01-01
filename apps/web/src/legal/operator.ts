// crosslah is a volunteer community project. The only detail the legal pages need is where to send requests
// (access, correction, withdrawing consent).
export const OPERATOR = {
  email: 'hello@crosslah.app', // the one address for privacy requests and everything else
  updated: '24 December 2026', // the Terms of Use
  privacyUpdated: '1 January 2027', // the Privacy Notice (v2.0.1: the order of the Shophouse tiles kept on the phone; v2.0.0: the look and tab style kept on the phone, the look in the once-a-day count; v1.9.0: the place and home station kept on the phone; v1.7.0: the pin on the Map)
};

export const contact = () => OPERATOR.email || '[privacy contact email]';
