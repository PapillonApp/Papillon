import { Cabanga as CabangaSession } from 'cabangajs';

import { Auth, Services } from "@/stores/account/types";
import { error } from "@/utils/logger/logger";
import { Capabilities, SchoolServicePlugin } from "../shared/types";
import { Homework } from "../shared/homework";
import { refreshCabangaAccount } from "./refresh";
import { getHomeworks } from "./homework";
import { Period, PeriodGrades } from '../shared/grade';
import { t } from 'i18next';
import { getGrades } from './grades';
import { Attendance } from '../shared/attendance';
import { getAttendance } from './attendance';
import { Kid } from '../shared/kid';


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

  async getHomeworks(weekNumber: number): Promise<Homework[]> {
    if (!this.session) throw error("Session is not valid", "Cabanga.getGradesPeriods");
    return await getHomeworks(this.session, this.accountId, weekNumber)
  }

  // This is an hack because Cabanga doesn't have dated periods.
  // It has periods, but they aren't dated, they're just to display rows in the school report.
  async getGradesPeriods(): Promise<Period[]> {
    const currentYear = (await this.session?.getSchool())?.activeSchoolYear
    const period: Period = {
      name: t("Grades_Scholar_Year"),
      start: new Date(currentYear, 7, 1),
      end: new Date(currentYear + 1, 6, 31),
      createdByAccount: this.accountId
    }

    return [period]
  }

  async getAttendancePeriods(): Promise<Period[]> {
    const currentYear = (await this.session?.getSchool())?.activeSchoolYear
    const period: Period = {
      name: t("Grades_Scholar_Year"),
      start: new Date(currentYear, 7, 1),
      end: new Date(currentYear + 1, 6, 31),
      createdByAccount: this.accountId
    }

    return [period]
  }

  async getGradesForPeriod(period: Period, kid?: Kid): Promise<PeriodGrades> {
    const currentYear = (await this.session?.getSchool())?.activeSchoolYear
    return await getGrades(this.accountId, this.session, period, currentYear)
  }

  async getAttendanceForPeriod(period: string): Promise<Attendance> {
    const currentYear = (await this.session?.getSchool())?.activeSchoolYear
    return await getAttendance(this.session, this.accountId, currentYear)
  }
}
