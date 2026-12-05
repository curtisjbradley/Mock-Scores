import { Router, Request, Response, NextFunction } from "express";
import * as coach from "../../providers/coachProvider";
import { DbError, NotFoundError } from "../../errors";
import { uuidRegex } from "../../authUtils";
import { dbQuery } from "../../db";
import { AuthenticatedRequest } from "../../types/express";
import { authedHandler } from "../../types/handlers";
import {
  coachAddedToTeam,
  EmailTemplate,
  isValidEmail,
  sendTrackedEmail,
} from "../../email";
import {
  getTeam,
  getTournamentFromTeamId,
} from "../../providers/coachProvider";
import {
  removeCoachHandler,
  addStudentHandler,
  updateStudentCustomDataHandler,
} from "../teamHandlers";

const router = Router({ mergeParams: true });

async function verifyTeamAccess(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const { session } = req as AuthenticatedRequest;
  const teamId = req.params.teamId as string;
  if (!uuidRegex.test(teamId))
    return res.status(400).json({ message: "Invalid team ID" });
  const row = (
    await dbQuery<{ coach_id: string }>(
      `(SELECT coach_id FROM team_coaches WHERE team_id=$1 AND coach_id=$2) UNION (SELECT delegate_id from tournament_owners where delegate_id =$2)`,
      [teamId, session.userId],
    )
  )?.rows[0];
  if (!row) return res.status(403).json({ message: "No access to this team" });
  next();
}

router.use(verifyTeamAccess);

/**
 * @swagger
 * /coach/teams/{teamId}/coaches:
 *   get:
 *     summary: List coaches on a team
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Array of coaches }
 */
router.get(
  "/coaches",
  authedHandler(async (req, res) => {
    return res
      .status(200)
      .json(await coach.getCoaches(req.params.teamId as string));
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/coaches:
 *   post:
 *     summary: Add a coach to a team by email
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email: { type: string, format: email }
 *     responses:
 *       201: { description: Coach added }
 *       400: { description: Missing email }
 */
router.post(
  "/coaches",
  authedHandler(async (req, res) => {
    const { email } = req.body as { email?: string };
    if (!email) return res.status(400).json({ message: "Missing email" });
    if (!isValidEmail(email))
      return res.status(400).json({ message: "Invalid email address" });

    const newCoach = await coach.addCoach(req.params.teamId as string, email);

    const teamPromise = getTeam(req.params.teamId as string);
    const tournamentPromise = getTournamentFromTeamId(
      req.params.teamId as string,
    );

    Promise.all([tournamentPromise, teamPromise])
      .then(([tournament, team]) => {
        if (!team || !tournament) return;
        const message: EmailTemplate = coachAddedToTeam(
          newCoach.name,
          team.name,
          tournament.name,
          team.id,
        );
        sendTrackedEmail(
          newCoach.email,
          message.subject,
          message.html,
          message.text,
          { type: "coach_invite", id: team.id },
        );
      })
      .catch((err) => console.error(err));

    return res.status(201).json(newCoach);
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/coaches/{coachId}:
 *   delete:
 *     summary: Remove a coach from a team
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: coachId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Removed }
 *       404: { description: Not found }
 */
router.delete("/coaches/:coachId", removeCoachHandler);

/**
 * @swagger
 * /coach/teams/{teamId}/coaches/{coachId}/toggle-notifications:
 *   post:
 *     summary: Toggle email notifications for a coach
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: coachId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       202: { description: Updated }
 *       404: { description: Not found }
 */
router.post(
  "/coaches/:coachId/toggle-notifications",
  authedHandler(async (req, res) => {
    const teamId = req.params.teamId as string;
    const coachId = req.params.coachId as string;
    if (!uuidRegex.test(teamId))
      return res.status(400).json({ message: "Invalid team ID" });
    if (!uuidRegex.test(coachId))
      return res.status(400).json({ message: "Invalid coach ID" });

    const updated = await coach.toggleNotifications(teamId, coachId);
    if (!updated) {
      return res.status(404).json({ message: "Coach not found." });
    }
    return res.status(202).json(updated);
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/students:
 *   get:
 *     summary: List students on a team roster
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Array of students }
 */
router.get(
  "/students",
  authedHandler(async (req, res) => {
    return res
      .status(200)
      .json(await coach.getStudents(req.params.teamId as string));
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/students:
 *   post:
 *     summary: Add a student to the team roster
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [student_name]
 *             properties:
 *               student_name: { type: string }
 *               pronouns: { type: string }
 *     responses:
 *       201: { description: Student added }
 *       400: { description: Missing student_name }
 *       409: { description: Student already on roster }
 */
router.post("/students", addStudentHandler);

/**
 * @swagger
 * /coach/teams/{teamId}/students/{studentId}:
 *   delete:
 *     summary: Remove a student from the roster
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: studentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Removed }
 *       400: { description: Invalid student ID }
 *       404: { description: Not found }
 */
router.delete(
  "/students/:studentId",
  authedHandler(async (req, res) => {
    const studentId = req.params.studentId as string;
    if (!uuidRegex.test(studentId))
      return res.status(400).json({ message: "Invalid student ID" });
    try {
      await coach.removeStudent(studentId);
      return res.status(204).send();
    } catch (e) {
      if (e instanceof NotFoundError)
        return res.status(404).json({ message: e.message });
      throw e;
    }
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/roster-columns:
 *   get:
 *     summary: List the tournament's custom roster columns (coach view)
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Array of custom roster columns }
 */
router.get(
  "/roster-columns",
  authedHandler(async (req, res) => {
    return res
      .status(200)
      .json(await coach.getRosterColumnsByTeam(req.params.teamId as string));
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/students/{studentId}/custom-data:
 *   put:
 *     summary: Set a student's custom roster column values
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: studentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [custom_data]
 *             properties:
 *               custom_data:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     column_id: { type: string, format: uuid }
 *                     value: { oneOf: [{ type: string }, { type: integer }, { type: boolean }] }
 *     responses:
 *       200: { description: Updated student }
 *       400: { description: Invalid student ID or custom_data }
 *       404: { description: Not found }
 */
router.put(
  "/students/:studentId/custom-data",
  authedHandler((req, res) =>
    updateStudentCustomDataHandler(req, res, req.params.teamId as string),
  ),
);

/**
 * @swagger
 * /coach/teams/{teamId}/pairings/{pairingId}/witness-order:
 *   get:
 *     summary: Get witness call order for a team in a pairing
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: pairingId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Witness call order }
 *       400: { description: Invalid pairing ID }
 */
router.get(
  "/pairings/:pairingId/witness-order",
  authedHandler(async (req, res) => {
    const pairingId = req.params.pairingId as string;
    if (!uuidRegex.test(pairingId))
      return res.status(400).json({ message: "Invalid pairing ID" });
    return res
      .status(200)
      .json(
        await coach.getWitnessCallOrder(pairingId, req.params.teamId as string),
      );
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/pairings/{pairingId}/witness-order:
 *   put:
 *     summary: Set witness call order for a team in a pairing
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: pairingId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [witness_ids]
 *             properties:
 *               witness_ids:
 *                 type: array
 *                 items: { type: string, format: uuid }
 *     responses:
 *       200: { description: Updated }
 *       400: { description: Invalid ID or witness_ids not an array }
 */
router.put(
  "/pairings/:pairingId/witness-order",
  authedHandler(async (req, res) => {
    const pairingId = req.params.pairingId as string;
    if (!uuidRegex.test(pairingId))
      return res.status(400).json({ message: "Invalid pairing ID" });
    const { witness_ids } = req.body as { witness_ids?: string[] };
    if (!Array.isArray(witness_ids))
      return res.status(400).json({ message: "witness_ids must be an array" });
    if (await coach.isPairingRoundLocked(pairingId))
      return res.status(409).json({
        message: "This round is locked; call order can no longer be edited.",
      });
    await coach.setWitnessCallOrder(
      pairingId,
      req.params.teamId as string,
      witness_ids,
    );
    return res.status(200).json({ success: true });
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/pairings/{pairingId}/assignments:
 *   get:
 *     summary: Get student role assignments for a team in a pairing
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: pairingId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Assignments }
 *       400: { description: Invalid pairing ID }
 */
router.get(
  "/pairings/:pairingId/assignments",
  authedHandler(async (req, res) => {
    const pairingId = req.params.pairingId as string;
    if (!uuidRegex.test(pairingId))
      return res.status(400).json({ message: "Invalid pairing ID" });
    const side = req.query.side;
    if (side !== undefined && side !== "P" && side !== "D")
      return res.status(400).json({ message: "side must be P or D" });
    return res
      .status(200)
      .json(
        await coach.getStudentAssignments(
          pairingId,
          req.params.teamId as string,
          side,
        ),
      );
  }),
);

/**
 * @swagger
 * /coach/teams/{teamId}/pairings/{pairingId}/assignments:
 *   put:
 *     summary: Upsert a student assignment for a scoring field
 *     tags: [Coach - Team]
 *     parameters:
 *       - in: path
 *         name: teamId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: pairingId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [field_id, student_id]
 *             properties:
 *               field_id: { type: string, format: uuid }
 *               student_id: { type: string, format: uuid }
 *               witness_id: { type: string, format: uuid }
 *     responses:
 *       200: { description: Assignment saved }
 *       400: { description: Missing or invalid fields }
 *       500: { description: Unable to save assignment }
 */
router.put(
  "/pairings/:pairingId/assignments",
  authedHandler(async (req, res) => {
    const pairingId = req.params.pairingId as string;
    if (!uuidRegex.test(pairingId))
      return res.status(400).json({ message: "Invalid pairing ID" });
    const { field_id, student_id, witness_id, side } = req.body as {
      field_id?: string;
      student_id?: string;
      witness_id?: string;
      side?: "P" | "D";
    };
    if (!field_id || !student_id || (side !== "P" && side !== "D"))
      return res.status(400).json({
        message: "field_id, student_id, and side (P or D) are required",
      });
    if (await coach.isPairingRoundLocked(pairingId))
      return res.status(409).json({
        message:
          "This round is locked; role assignments can no longer be edited.",
      });
    try {
      return res
        .status(200)
        .json(
          await coach.upsertStudentAssignment(
            pairingId,
            req.params.teamId as string,
            field_id,
            student_id,
            side,
            witness_id ?? null,
          ),
        );
    } catch (e) {
      if (e instanceof DbError)
        return res.status(500).json({ message: "Unable to save assignment" });
      throw e;
    }
  }),
);

router.post(
  "/pairings/:pairingId/assignments/bulk",
  authedHandler(async (req, res) => {
    const pairingId = req.params.pairingId as string;
    if (!uuidRegex.test(pairingId))
      return res.status(400).json({ message: "Invalid pairing ID" });
    const { assignments } = req.body as {
      assignments?: {
        field_id: string;
        student_id: string;
        side: "P" | "D";
        witness_id?: string | null;
      }[];
    };
    if (!Array.isArray(assignments))
      return res.status(400).json({ message: "assignments must be an array" });
    if (
      assignments.some(
        (a) =>
          !a.field_id || !a.student_id || (a.side !== "P" && a.side !== "D"),
      )
    ) {
      return res.status(400).json({
        message:
          "Each assignment requires field_id, student_id, and side (P or D)",
      });
    }
    if (await coach.isPairingRoundLocked(pairingId))
      return res.status(409).json({
        message:
          "This round is locked; role assignments can no longer be edited.",
      });
    try {
      await coach.bulkUpsertStudentAssignments(
        pairingId,
        req.params.teamId as string,
        assignments,
      );
      return res.status(200).json({ success: true });
    } catch (e) {
      if (e instanceof DbError)
        return res.status(500).json({ message: "Unable to save assignments" });
      throw e;
    }
  }),
);

// ── Default witness call order ────────────────────────────────────────────────

router.get(
  "/default-witness-order",
  authedHandler(async (req, res) => {
    const side = req.query.side;
    if (side !== undefined && side !== "P" && side !== "D")
      return res.status(400).json({ message: "side must be P or D" });
    return res
      .status(200)
      .json(
        await coach.getDefaultWitnessCallOrder(
          req.params.teamId as string,
          side,
        ),
      );
  }),
);

router.put(
  "/default-witness-order",
  authedHandler(async (req, res) => {
    const { witness_ids, side } = req.body as {
      witness_ids?: string[];
      side?: "P" | "D";
    };
    if (!Array.isArray(witness_ids) || (side !== "P" && side !== "D"))
      return res.status(400).json({
        message: "witness_ids must be an array and side must be P or D",
      });
    await coach.setDefaultWitnessCallOrder(
      req.params.teamId as string,
      side,
      witness_ids,
    );
    return res.status(200).json({ success: true });
  }),
);

// ── Default student assignments ────────────────────────────────────────────────

router.get(
  "/default-assignments",
  authedHandler(async (req, res) => {
    const side = req.query.side;
    if (side !== undefined && side !== "P" && side !== "D")
      return res.status(400).json({ message: "side must be P or D" });
    return res
      .status(200)
      .json(
        await coach.getDefaultStudentAssignments(
          req.params.teamId as string,
          side,
        ),
      );
  }),
);

router.put(
  "/default-assignments",
  authedHandler(async (req, res) => {
    const { field_id, student_id, witness_id, side } = req.body as {
      field_id?: string;
      student_id?: string;
      witness_id?: string;
      side?: "P" | "D";
    };
    if (!field_id || !student_id || (side !== "P" && side !== "D"))
      return res.status(400).json({
        message: "field_id, student_id, and side (P or D) are required",
      });
    await coach.upsertDefaultStudentAssignment(
      req.params.teamId as string,
      field_id,
      student_id,
      side,
      witness_id ?? null,
    );
    return res.status(200).json({ success: true });
  }),
);

router.delete(
  "/default-assignments",
  authedHandler(async (req, res) => {
    const { field_id, witness_id, side } = req.body as {
      field_id?: string;
      witness_id?: string;
      side?: "P" | "D";
    };
    if (!field_id || (side !== "P" && side !== "D"))
      return res
        .status(400)
        .json({ message: "field_id and side (P or D) are required" });
    await coach.deleteDefaultStudentAssignment(
      req.params.teamId as string,
      field_id,
      side,
      witness_id ?? null,
    );
    return res.status(200).json({ success: true });
  }),
);

router.put(
  "/default-configuration",
  authedHandler(async (req, res) => {
    const { side, witness_ids, assignments } = req.body as {
      side?: "P" | "D";
      witness_ids?: string[];
      assignments?: {
        field_id: string;
        student_id: string;
        witness_id?: string | null;
      }[];
    };
    if (
      (side !== "P" && side !== "D") ||
      !Array.isArray(witness_ids) ||
      !Array.isArray(assignments) ||
      assignments.some((a) => !a.field_id || !a.student_id)
    ) {
      return res.status(400).json({
        message: "side, witness_ids, and valid assignments are required",
      });
    }
    await coach.setDefaultTeamConfiguration(
      req.params.teamId as string,
      side,
      witness_ids,
      assignments,
    );
    return res.status(200).json({ success: true });
  }),
);

export default router;
