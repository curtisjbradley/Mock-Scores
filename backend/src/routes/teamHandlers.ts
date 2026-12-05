import { Request, Response } from "express";
import * as coachProvider from "../providers/coachProvider";
import {
  AlreadyExistsError,
  ImproperDataError,
  NotFoundError,
} from "../errors";
import { uuidRegex } from "../authUtils";
import type { IStudent } from "@mock-scores/shared";

type CustomDatum = NonNullable<IStudent["custom_data"]>[number];

/** Validates roster value IDs and scalar values. */
function parseCustomData(input: unknown): CustomDatum[] | null {
  if (!Array.isArray(input)) return null;
  const out: CustomDatum[] = [];
  for (const entry of input) {
    if (typeof entry !== "object" || entry === null) return null;
    const { column_id, value } = entry as Record<string, unknown>;
    if (typeof column_id !== "string" || !uuidRegex.test(column_id))
      return null;
    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    )
      return null;
    out.push({ column_id, value });
  }
  return out;
}

export async function removeCoachHandler(
  req: Request,
  res: Response,
): Promise<Response> {
  try {
    await coachProvider.removeCoach(
      req.params.teamId as string,
      req.params.coachId as string,
    );
    return res.status(204).send();
  } catch (e) {
    if (e instanceof NotFoundError)
      return res.status(404).json({ message: (e as NotFoundError).message });
    throw e;
  }
}

export async function addStudentHandler(
  req: Request,
  res: Response,
): Promise<Response> {
  const { student_name, pronouns } = req.body as {
    student_name?: string;
    pronouns?: string;
  };
  if (!student_name?.trim())
    return res.status(400).json({ message: "Missing student_name" });
  try {
    return res
      .status(201)
      .json(
        await coachProvider.addStudent(
          req.params.teamId as string,
          student_name.trim(),
          pronouns ?? null,
        ),
      );
  } catch (e) {
    if (e instanceof AlreadyExistsError)
      return res.status(409).json({ message: "Student already on roster" });
    throw e;
  }
}

export async function updateStudentCustomDataHandler(
  req: Request,
  res: Response,
  coachTeamId?: string,
  organizerTeamId?: string,
  tournamentId?: string,
): Promise<Response> {
  const studentId = req.params.studentId as string;
  if (!uuidRegex.test(studentId))
    return res.status(400).json({ message: "Invalid student ID" });
  const customData = parseCustomData(
    (req.body as { custom_data?: unknown }).custom_data,
  );
  if (customData === null)
    return res.status(400).json({ message: "Invalid custom_data" });
  try {
    return res
      .status(200)
      .json(
        await coachProvider.updateStudentCustomData(
          studentId,
          customData,
          coachTeamId,
          organizerTeamId,
          tournamentId,
        ),
      );
  } catch (e) {
    if (e instanceof ImproperDataError)
      return res.status(400).json({ message: e.message });
    if (e instanceof NotFoundError)
      return res.status(404).json({ message: (e as NotFoundError).message });
    throw e;
  }
}
