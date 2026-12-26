import { Cabanga as CabangaSession } from 'cabangajs'

import { Auth, Services } from "@/stores/account/types";
import { Capabilities, SchoolServicePlugin } from "../shared/types";
import { refreshCabangaAccount } from "./refresh"

export class Cabanga implements SchoolServicePlugin {
  displayName = "Cabanga"
  service = Services.CABANGA;
  capabilities: Capabilities[] = [Capabilities.REFRESH, Capabilities.HOMEWORK, Capabilities.GRADES, Capabilities.ATTENDANCE, Capabilities.ATTENDANCE_PERIODS, Capabilities.TIMETABLE];
  session: CabangaSession | undefined = undefined;
  authData: Auth = {};

  constructor(public accountId: string) { }

  async refreshAccount(credentials: Auth) {
    const { auth, session } = await refreshCabangaAccount(this.accountId, credentials);
    this.authData = auth;
    this.session = this.withSingleFlight(session);
    return this;
  }

  private withSingleFlight(session: CabangaSession): CabangaSession {
    let pending: Promise<boolean> | null = null;
    const original = session.refreshAccessToken.bind(session);
    session.refreshAccessToken = () => {
      pending ??= original().finally(() => { pending = null; });
      return pending;
    };
    return session;
  }
}
