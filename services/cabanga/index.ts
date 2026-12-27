import { Attribution, Cabanga as CabangaSession } from 'cabangajs';
import { t } from 'i18next';

import { Auth, Services } from "@/stores/account/types";
import { error } from "@/utils/logger/logger";

import { Attendance } from '../shared/attendance';
import { Period, PeriodGrades } from '../shared/grade';
import { Homework } from "../shared/homework";
import { Kid } from '../shared/kid';
import { Capabilities, SchoolServicePlugin } from "../shared/types";
import { getAttendance } from './attendance';
import { getGrades } from './grades';
import { getHomeworks, setHomeworkData } from "./homework";
import { refreshCabangaAccount } from "./refresh";


export class Cabanga implements SchoolServicePlugin {
  displayName = "Cabanga"
  service = Services.CABANGA;
  capabilities: Capabilities[] = [Capabilities.REFRESH, Capabilities.HOMEWORK, Capabilities.GRADES, Capabilities.ATTENDANCE, Capabilities.ATTENDANCE_PERIODS];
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
    if (this.session) {
      return await getHomeworks(this.session, this.accountId, weekNumber)
    }

    error("Session is not valid", "Cabanga.getHomeworks");
  }

  async setHomeworkCompletion(homework: Homework, state: boolean | undefined): Promise<Homework> {
    if (this.session) {
      return await setHomeworkData(this.session, this.accountId, homework, state)
    }

    error("Session is not valid", "Cabanga.setHomeworkCompletion");
  }

  // This is an hack because Cabanga doesn't have dated periods.
  // It has periods, but they aren't dated, they're just to display rows in the school report.
  async getGradesPeriods(): Promise<Period[]> {
    if (this.session) {
      const currentYear = (await this.session?.getSchool())?.activeSchoolYear
      const period: Period = {
        name: t("Grades_Scholar_Year"),
        start: new Date(currentYear, 7, 1),
        end: new Date(currentYear + 1, 6, 31),
        createdByAccount: this.accountId
      }

      return [period]
    }

    error("Session is not valid", "Cabanga.getGradesPeriods");
  }

  async getAttendancePeriods(): Promise<Period[]> {
    if (this.session) {
      const currentYear = (await this.session?.getSchool())?.activeSchoolYear
      const period: Period = {
        name: t("Grades_Scholar_Year"),
        start: new Date(currentYear, 7, 1),
        end: new Date(currentYear + 1, 6, 31),
        createdByAccount: this.accountId
      }

      return [period]
    }

    error("Session is not valid", "Cabanga.getAttendancePeriods");
  }

  async getGradesForPeriod(period: Period, kid?: Kid): Promise<PeriodGrades> {
    if (this.session) {
      const currentYear = (await this.session?.getSchool())?.activeSchoolYear
      return await getGrades(this.accountId, this.session, period, currentYear)
    }

    error("Session is not valid", "Cabanga.getGradesForPeriod");
  }

  async getAttendanceForPeriod(period: string): Promise<Attendance> {
    if (this.session) {
      const currentYear = (await this.session?.getSchool())?.activeSchoolYear
      return await getAttendance(this.session, this.accountId, currentYear)
    }

    error("Session is not valid", "Cabanga.getAttendanceForPeriod");
  }
}
