import { Grade } from "@/services/shared/grade";
import { getSubjectAverageByProperty, ScoreProperty } from "./helpers";

const PapillonWeightedAvg = (grades: Grade[], key: ScoreProperty = "studentScore"): number =>
  getSubjectAverageByProperty(grades, key);

export default PapillonWeightedAvg;