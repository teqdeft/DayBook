// The requests module (CONTRACT 33, Modules): one Requests page for PMs, HR and Admins, and Seen.
// Other code imports only this: import { requests } from '@/modules/requests' (client code imports
// the pure @/modules/requests/kinds directly). It reads attendance, reports, projects and users
// through their services and writes only request_views (migration 024).
import { kindOfType, kindsFor, seenSinceOf } from './kinds';
import { listFor } from './service';
import { recordViews, seenForHandler, seenForPerson } from './views';

export const requests = {
  kindsFor,
  kindOfType,
  seenSinceOf,
  listFor,
  recordViews,
  seenForHandler,
  seenForPerson,
};
