jest.mock("../../src/email", () => jest.requireActual("../mocks/email"));

import request from "supertest";
import app from "../../src/appService";
import { dbQuery } from "../../src/db";
import { setupAuth, makeAuth } from "../helpers/auth";
import { DbError } from "../../src/errors";

const mockDbQuery = dbQuery as jest.MockedFunction<typeof dbQuery>;

const TOURNAMENT_ID = "a1b2c3d4-e5f6-4789-abcd-ef1234567890";
const SCORER_ID = "b2c3d4e5-f6a7-4901-bcde-f12345678901";
const ORG_ID = "c3d4e5f6-a7b8-4012-8def-123456789012";
const ROUND_ID = "d4e5f6a7-b8c9-4123-9efa-234567890123";
const PAIRING_ID = "e5f6a7b8-c9d0-4234-afab-345678901234";

const getToken = setupAuth();
const auth = () => makeAuth(getToken());

beforeEach(() => {
  mockDbQuery.mockReset();
});

/** Mock verifyUser session + verifyTournamentAccess ownership check */
function mockAccess() {
  mockDbQuery.mockResolvedValueOnce({
    rows: [{ role: "owner" }],
    rowCount: 1,
  } as any);
}

/** Mock verifyUser session + verifyTournamentOwner ownership check */
function mockOwnerAccess() {
  mockDbQuery.mockResolvedValueOnce({
    rows: [{ role: "owner" }],
    rowCount: 1,
  } as any);
}

// ─── GET /api/organizer/tournament/ ──────────────────────────────────────────
describe("GET /api/organizer/tournament/", () => {
  it("returns 401 with no token", async () => {
    const res = await request(app).get("/organizer/tournament/");
    expect(res.status).toBe(401);
  });

  it("returns 200 with tournaments list", async () => {
    const tournaments = [{ id: TOURNAMENT_ID, name: "Test" }];
    mockDbQuery.mockResolvedValueOnce({
      rows: tournaments,
      rowCount: 1,
    } as any);
    const res = await request(app).get("/organizer/tournament/").set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toEqual(tournaments);
  });

  it("returns 500 when getTournaments throws DbError", async () => {
    mockDbQuery.mockResolvedValueOnce(null);
    const res = await request(app).get("/organizer/tournament/").set(auth());
    expect(res.status).toBe(500);
  });
});

// ─── POST /api/organizer/tournament/ ─────────────────────────────────────────
describe("POST /api/organizer/tournament/", () => {
  const payload = {
    tournament: { name: "T", location: "L", startDate: null, endDate: null },
    caseFormat: {
      caseName: "C",
      criminalCase: false,
      pWitnessesCalled: 2,
      dWitnessesCalled: 2,
      hasSwing: false,
      pWitnessNames: [],
      dWitnessNames: [],
      swingWitnessNames: [],
    },
    scoringCategories: [],
    standingsConfigId: null,
  };

  it("returns 201 on success", async () => {
    const tournament = { id: TOURNAMENT_ID, name: "T" };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // format insert
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // tournament insert
      .mockResolvedValueOnce({ rows: [tournament], rowCount: 1 } as any) // SELECT tournament
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // addTournamentOrganizer
    const res = await request(app)
      .post("/organizer/tournament/")
      .set(auth())
      .send(payload);
    expect(res.status).toBe(201);
    expect(res.body.id).toBe(TOURNAMENT_ID);
  });

  it("returns 500 when createTournament fails", async () => {
    mockDbQuery.mockResolvedValueOnce(null); // format insert fails
    const res = await request(app)
      .post("/organizer/tournament/")
      .set(auth())
      .send(payload);
    expect(res.status).toBe(500);
  });
});

// ─── DELETE /api/organizer/tournament/:tournamentId ───────────────────────────
describe("DELETE /api/organizer/tournament/:tournamentId", () => {
  it("returns 400 for invalid UUID", async () => {
    const res = await request(app)
      .delete("/organizer/tournament/not-a-uuid")
      .set(auth());
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockOwnerAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // ballots
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // presider assignments
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // roster fields
      .mockResolvedValueOnce({
        rows: [{ id: TOURNAMENT_ID }],
        rowCount: 1,
      } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth());
    expect(res.status).toBe(204);
  });

  it("returns 403 when not owner", async () => {
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ role: "delegate" }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth());
    expect(res.status).toBe(403);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId ──────────────────────────────
describe("GET /api/organizer/tournament/:tournamentId", () => {
  it("returns 403 when no tournament access", async () => {
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth());
    expect(res.status).toBe(403);
  });

  it("returns 200 with tournament data", async () => {
    mockAccess();
    const tournament = { id: TOURNAMENT_ID, name: "Test" };
    mockDbQuery.mockResolvedValueOnce({
      rows: [tournament],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(TOURNAMENT_ID);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/scorers ──────────────────────
describe("GET /api/organizer/tournament/:tournamentId/scorers", () => {
  it("returns 200 with scorers", async () => {
    mockAccess();
    const scorers = [
      {
        scorer_id: SCORER_ID,
        name: "A B",
        email: "a@b.com",
        is_paper: false,
        willing_to_preside: true,
      },
    ];
    mockDbQuery.mockResolvedValueOnce({ rows: scorers, rowCount: 1 } as any); // SELECT scorers
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // SELECT co-scoring preferences
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ ...scorers[0], prefers_to_score_with: [] }]);
  });
});

// ─── POST /api/organizer/tournament/:tournamentId/scorers ─────────────────────
describe("POST /api/organizer/tournament/:tournamentId/scorers", () => {
  const scorer = {
    scorer_id: SCORER_ID,
    name: "A B",
    email: "a@b.com",
    is_paper: false,
    willing_to_preside: true,
  };

  it("returns 409 when scorer fields missing", async () => {
    mockAccess();
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send({ email: "a@b.com" });
    expect(res.status).toBe(409);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send(scorer);
    expect(res.status).toBe(200);
  });
});

// ─── DELETE /api/organizer/tournament/:tournamentId/scorers ───────────────────
describe("DELETE /api/organizer/tournament/:tournamentId/scorers", () => {
  it("returns 400 when scorer_id missing", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ scorer_id: SCORER_ID }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send({ scorer_id: SCORER_ID });
    expect(res.status).toBe(204);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/organizers ───────────────────
describe("GET /api/organizer/tournament/:tournamentId/organizers", () => {
  it("returns 200 with organizers", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // active
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // invited
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/organizer/tournament/:tournamentId/organizers ──────────────────
describe("POST /api/organizer/tournament/:tournamentId/organizers", () => {
  it("returns 400 when organizer fields missing", async () => {
    mockAccess();
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { name: "Bob" } });
    expect(res.status).toBe(400);
  });

  it("returns 201 on success (new invite)", async () => {
    mockAccess();
    const inviteRow = {
      id: ORG_ID,
      tournament_id: TOURNAMENT_ID,
      name: "Bob",
      email: "b@c.com",
    };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // SELECT auth (user not found)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // SELECT duplicate invite check
      .mockResolvedValueOnce({ rows: [inviteRow], rowCount: 1 } as any) // INSERT invite
      .mockResolvedValueOnce({
        rows: [{ tournament_id: TOURNAMENT_ID, name: "Test Tournament" }],
        rowCount: 1,
      } as any); // getTournament (email)
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { name: "Bob", email: "b@c.com", role: "delegate" } });
    await new Promise(setImmediate);
    expect(res.status).toBe(201);
  });
});

// ─── DELETE /api/organizer/tournament/:tournamentId/organizers ────────────────
describe("DELETE /api/organizer/tournament/:tournamentId/organizers", () => {
  it("returns 400 when id missing", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { name: "Bob", email: "b@c.com", role: "delegate" } });
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: ORG_ID }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({
        organizer: {
          id: ORG_ID,
          name: "Bob",
          email: "b@c.com",
          role: "delegate",
          has_joined: false,
        },
      });
    expect(res.status).toBe(204);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/courtrooms ───────────────────
describe("GET /api/organizer/tournament/:tournamentId/courtrooms", () => {
  it("returns 200 with courtrooms", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: "c1", name: "Room 1" }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/organizer/tournament/:tournamentId/courtrooms ──────────────────
describe("POST /api/organizer/tournament/:tournamentId/courtrooms", () => {
  it("returns 400 when name missing", async () => {
    mockAccess();
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 201 on success", async () => {
    mockAccess();
    const row = {
      id: "c1",
      tournament_id: TOURNAMENT_ID,
      name: "Room 1",
      location: null,
    };
    mockDbQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 } as any);
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ id: "c1", name: "Room 1" });
    expect(res.status).toBe(201);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/rounds ───────────────────────
describe("GET /api/organizer/tournament/:tournamentId/rounds", () => {
  it("returns 200 with rounds", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/rounds`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/organizer/tournament/:tournamentId/rounds ──────────────────────
describe("POST /api/organizer/tournament/:tournamentId/rounds", () => {
  it("returns 201 on success", async () => {
    mockAccess();
    const round = {
      round_id: ROUND_ID,
      name: "Round 1",
      round_time: null,
      results_public: false,
      teams_public: false,
    };
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ num_rounds: "0" }],
        rowCount: 1,
      } as any) // COUNT
      .mockResolvedValueOnce({ rows: [round], rowCount: 1 } as any); // INSERT
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/rounds`)
      .set(auth());
    expect(res.status).toBe(201);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/teams ────────────────────────
describe("GET /api/organizer/tournament/:tournamentId/teams", () => {
  it("returns 200 with teams", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // joined
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // invited
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/organizer/tournament/:tournamentId/teams ───────────────────────
describe("POST /api/organizer/tournament/:tournamentId/teams", () => {
  it("returns 400 when team fields missing", async () => {
    mockAccess();
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { name: "Eagles" } });
    expect(res.status).toBe(400);
  });

  it("returns 409 when team name already exists", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: "existing" }],
      rowCount: 1,
    } as any); // teamNameExists
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { name: "Eagles", coach_email: "c@d.com" } });
    expect(res.status).toBe(409);
  });

  it("returns 201 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // teamNameExists
      .mockResolvedValueOnce({
        rows: [
          {
            id: "team1",
            tournament_id: TOURNAMENT_ID,
            name: "Eagles",
            code: "Eagles",
          },
        ],
        rowCount: 1,
      } as any) // INSERT team
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // SELECT auth (no user → invite)
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { name: "Eagles", coach_email: "c@d.com" } });
    expect(res.status).toBe(201);
  });
});

// ─── GET /api/organizer/tournament/standings-templates ───────────────────────
describe("GET /api/organizer/tournament/standings-templates", () => {
  it("returns 200 with templates", async () => {
    const templates = [
      { id: "st1", label: "Default", description: "Desc", config_id: "cfg1" },
    ];
    mockDbQuery.mockResolvedValueOnce({ rows: templates, rowCount: 1 } as any);
    const res = await request(app)
      .get("/organizer/tournament/standings-templates")
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toEqual(templates);
  });
});

// ─── PATCH /api/organizer/tournament/:tournamentId ────────────────────────────
describe("PATCH /api/organizer/tournament/:tournamentId", () => {
  it("returns 400 when tournament body missing", async () => {
    mockAccess();
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: TOURNAMENT_ID }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}`)
      .set(auth())
      .send({
        tournament: {
          name: "Updated",
          location: "L",
          startDate: null,
          endDate: null,
        },
      });
    expect(res.status).toBe(200);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/format ───────────────────────
describe("GET /api/organizer/tournament/:tournamentId/format", () => {
  it("returns 200 with format", async () => {
    mockAccess();
    const format = {
      caseName: "C",
      criminalCase: false,
      pWitnessesCalled: 2,
      dWitnessesCalled: 2,
    };
    mockDbQuery.mockResolvedValueOnce({ rows: [format], rowCount: 1 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth());
    expect(res.status).toBe(200);
  });

  it("returns 404 when format not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth());
    expect(res.status).toBe(404);
  });
});

// ─── PATCH /api/organizer/tournament/:tournamentId/format ─────────────────────
describe("PATCH /api/organizer/tournament/:tournamentId/format", () => {
  it("returns 400 when witnesses called is negative", async () => {
    mockAccess();
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth())
      .send({ pWitnessesCalled: -1 });
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ case_format_id: "fmt1" }],
        rowCount: 1,
      } as any) // SELECT formatID
      .mockResolvedValueOnce({
        rows: [{ id: TOURNAMENT_ID }],
        rowCount: 1,
      } as any); // UPDATE
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth())
      .send({ caseName: "C", criminalCase: false });
    expect(res.status).toBe(200);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/witnesses ────────────────────
describe("GET /api/organizer/tournament/:tournamentId/witnesses", () => {
  it("returns 200 with witnesses", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ case_format_id: "fmt1" }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({
        rows: [
          { side: "P", name: "Alice" },
          { side: "D", name: "Bob" },
        ],
        rowCount: 2,
      } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/witnesses`)
      .set(auth());
    expect(res.status).toBe(200);
  });

  it("returns 404 when witnesses not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/witnesses`)
      .set(auth());
    expect(res.status).toBe(404);
  });
});

// ─── PATCH /api/organizer/tournament/:tournamentId/witnesses ──────────────────
describe("PATCH /api/organizer/tournament/:tournamentId/witnesses", () => {
  it("returns 400 when witness name is empty", async () => {
    mockAccess();
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/witnesses`)
      .set(auth())
      .send({ pWitnessNames: [""], dWitnessNames: [], swingWitnessNames: [] });
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ case_format_id: "fmt1" }],
        rowCount: 1,
      } as any) // SELECT formatID
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // DELETE witnesses
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT Alice
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // INSERT Bob
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/witnesses`)
      .set(auth())
      .send({
        pWitnessNames: ["Alice"],
        dWitnessNames: ["Bob"],
        swingWitnessNames: [],
      });
    expect(res.status).toBe(200);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/standings-config ─────────────
describe("GET /api/organizer/tournament/:tournamentId/standings-config", () => {
  it("returns 200 with config", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: "sc1", standings_dsl: "(config (columns) (tiebreakers))" }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/standings-config`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── GET /api/organizer/tournament/:tournamentId/scoring-categories ───────────
describe("GET /api/organizer/tournament/:tournamentId/scoring-categories", () => {
  it("returns 200 with categories", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/scoring-categories`)
      .set(auth());
    expect(res.status).toBe(200);
  });
});

// ─── PUT /api/organizer/tournament/:tournamentId/scorers ──────────────────────
describe("PUT /api/organizer/tournament/:tournamentId/scorers", () => {
  const scorer = {
    scorer_id: SCORER_ID,
    name: "A B",
    email: "a@b.com",
    is_paper: false,
    willing_to_preside: true,
  };

  it("returns 409 when scorer fields missing", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send({ email: "a@b.com" });
    expect(res.status).toBe(409);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [scorer], rowCount: 1 } as any);
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/scorers`)
      .set(auth())
      .send(scorer);
    expect(res.status).toBe(200);
  });
});

// ─── POST /api/organizer/tournament/duplicate/:tournamentId ───────────────────
describe("POST /api/organizer/tournament/duplicate/:tournamentId", () => {
  it("returns 400 for invalid UUID", async () => {
    const res = await request(app)
      .post("/organizer/tournament/duplicate/not-a-uuid")
      .set(auth());
    expect(res.status).toBe(400);
  });

  it("returns 201 on success", async () => {
    mockAccess();
    const sourceTournament = {
      id: TOURNAMENT_ID,
      name: "Test",
      case_format_id: "fmt1",
    };
    const newTournament = {
      id: "new1d000-0000-0000-0000-000000000000",
      name: "Test (copy)",
    };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [sourceTournament], rowCount: 1 } as any) // getTournament
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT format
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT tournament
      .mockResolvedValueOnce({ rows: [newTournament], rowCount: 1 } as any) // SELECT new tournament
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // addTournamentOrganizer
    const res = await request(app)
      .post(`/organizer/tournament/duplicate/${TOURNAMENT_ID}`)
      .set(auth())
      .send({});
    expect(res.status).toBe(201);
  });

  it("returns 404 when source tournament not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // getTournament throws NotFoundError
    const res = await request(app)
      .post(`/organizer/tournament/duplicate/${TOURNAMENT_ID}`)
      .set(auth())
      .send({});
    expect(res.status).toBe(404);
  });

  it("returns 201 with scorers option", async () => {
    mockAccess();
    const source = { id: TOURNAMENT_ID, name: "Test", case_format_id: "fmt1" };
    const newT = {
      id: "new1d000-0000-0000-0000-000000000000",
      name: "Test (copy)",
    };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [source], rowCount: 1 } as any) // getTournament
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT format
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT tournament
      .mockResolvedValueOnce({
        rows: [
          {
            scorer_id: "s1",
            name: "A B",
            email: "a@b.com",
            is_paper: false,
            willing_to_preside: true,
          },
        ],
        rowCount: 1,
      } as any) // SELECT scorers
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT scorer
      .mockResolvedValueOnce({ rows: [newT], rowCount: 1 } as any) // SELECT new tournament
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // addTournamentOrganizer
    const res = await request(app)
      .post(`/organizer/tournament/duplicate/${TOURNAMENT_ID}`)
      .set(auth())
      .send({ scorers: true });
    expect(res.status).toBe(201);
  });

  it("returns 201 with courtrooms option", async () => {
    mockAccess();
    const source = { id: TOURNAMENT_ID, name: "Test", case_format_id: "fmt1" };
    const newT = {
      id: "new1d000-0000-0000-0000-000000000000",
      name: "Test (copy)",
    };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [source], rowCount: 1 } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT format
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT tournament
      .mockResolvedValueOnce({
        rows: [{ name: "Room 1", location: null }],
        rowCount: 1,
      } as any) // SELECT courtrooms
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT courtroom
      .mockResolvedValueOnce({ rows: [newT], rowCount: 1 } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
    const res = await request(app)
      .post(`/organizer/tournament/duplicate/${TOURNAMENT_ID}`)
      .set(auth())
      .send({ courtrooms: true });
    expect(res.status).toBe(201);
  });

  it("returns 201 with witnesses option", async () => {
    mockAccess();
    const source = { id: TOURNAMENT_ID, name: "Test", case_format_id: "fmt1" };
    const newT = {
      id: "new1d000-0000-0000-0000-000000000000",
      name: "Test (copy)",
    };
    mockDbQuery
      .mockResolvedValueOnce({ rows: [source], rowCount: 1 } as any)
      .mockResolvedValueOnce({
        rows: [
          {
            case_name: "C",
            criminal_case: false,
            p_witnesses_called: 2,
            d_witnesses_called: 2,
            has_swing: false,
          },
        ],
        rowCount: 1,
      } as any) // SELECT format
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT format
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT tournament
      .mockResolvedValueOnce({
        rows: [{ side: "P", name: "W1" }],
        rowCount: 1,
      } as any) // SELECT witnesses
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT witness
      .mockResolvedValueOnce({ rows: [newT], rowCount: 1 } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
    const res = await request(app)
      .post(`/organizer/tournament/duplicate/${TOURNAMENT_ID}`)
      .set(auth())
      .send({ witnesses: true });
    expect(res.status).toBe(201);
  });
});

// ─── Round sub-routes ─────────────────────────────────────────────────────────
// Helper: mock access + round lookup
function mockRoundAccess(round: object) {
  mockAccess();
  mockDbQuery.mockResolvedValueOnce({ rows: [round], rowCount: 1 } as any);
}

const ROUND_BASE = {
  round_id: ROUND_ID,
  name: "Round 1",
  round_time: null,
  results_public: false,
  teams_public: false,
};
const ROUND_URL = `/organizer/tournament/${TOURNAMENT_ID}/rounds/${ROUND_ID}`;

describe("GET /api/organizer/tournament/:tournamentId/rounds/:round", () => {
  it("returns 400 for invalid round UUID", async () => {
    mockAccess();
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/rounds/bad-uuid`)
      .set(auth());
    expect(res.status).toBe(400);
  });

  it("returns 404 when round not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app).get(ROUND_URL).set(auth());
    expect(res.status).toBe(404);
  });

  it("returns 200 with round data", async () => {
    mockRoundAccess(ROUND_BASE);
    const res = await request(app).get(ROUND_URL).set(auth());
    expect(res.status).toBe(200);
    expect(res.body.round_id).toBe(ROUND_ID);
  });
});

describe("PATCH /api/organizer/tournament/:tournamentId/rounds/:round", () => {
  it("returns 400 when required fields missing", async () => {
    mockRoundAccess(ROUND_BASE);
    const res = await request(app)
      .patch(ROUND_URL)
      .set(auth())
      .send({ name: "R1" });
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockRoundAccess(ROUND_BASE);
    // updateRound: SELECT `locked FOR UPDATE`, then UPDATE returning the row.
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ locked: false }],
      rowCount: 1,
    } as any);
    mockDbQuery.mockResolvedValueOnce({
      rows: [ROUND_BASE],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .patch(ROUND_URL)
      .set(auth())
      .send({ name: "R1", results_public: false, teams_public: false });
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/organizer/tournament/:tournamentId/rounds/:round", () => {
  it("returns 204 on success", async () => {
    mockRoundAccess(ROUND_BASE);
    mockDbQuery.mockResolvedValueOnce({
      rows: [ROUND_BASE],
      rowCount: 1,
    } as any);
    const res = await request(app).delete(ROUND_URL).set(auth());
    expect(res.status).toBe(204);
  });
});

// ─── Pairings ─────────────────────────────────────────────────────────────────
const PAIRINGS_URL = `${ROUND_URL}/pairings`;
const PAIRING_BASE_URL = `/organizer/tournament/${TOURNAMENT_ID}/pairings`;
const PAIRING_URL = `${PAIRING_BASE_URL}/${PAIRING_ID}`;
const TEAM_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TEAM_B = "bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb";
const COURTROOM_ID = "cccccccc-cccc-4ccc-accc-cccccccccccc";

const PAIRING_BASE = {
  pairing_id: PAIRING_ID,
  round_id: ROUND_ID,
  p_team: TEAM_A,
  d_team: TEAM_B,
  courtroom: COURTROOM_ID,
};

/** Mock verifyTournamentAccess + verifyPairing/getPairing. */
function mockPairingAccess(pairing: object = PAIRING_BASE) {
  mockAccess();
  mockDbQuery.mockResolvedValueOnce({ rows: [pairing], rowCount: 1 } as any);
}

describe("GET /api/organizer/tournament/:tournamentId/rounds/:round/pairings", () => {
  it("returns 200 with pairings", async () => {
    mockRoundAccess(ROUND_BASE);
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app).get(PAIRINGS_URL).set(auth());
    expect(res.status).toBe(200);
  });
});

describe("POST /api/organizer/tournament/:tournamentId/rounds/:round/pairings", () => {
  it("returns 400 when fields missing", async () => {
    mockRoundAccess(ROUND_BASE);
    const res = await request(app)
      .post(PAIRINGS_URL)
      .set(auth())
      .send({ prosectionID: TEAM_A });
    expect(res.status).toBe(400);
  });

  it("returns 400 when prosecution and defense are the same team", async () => {
    mockRoundAccess(ROUND_BASE);
    const res = await request(app)
      .post(PAIRINGS_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_A,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(400);
  });

  it("returns 201 on success", async () => {
    mockRoundAccess(ROUND_BASE);
    const pairing = { id: PAIRING_ID, round_id: ROUND_ID };
    mockDbQuery.mockResolvedValueOnce({ rows: [pairing], rowCount: 1 } as any);
    const res = await request(app)
      .post(PAIRINGS_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(201);
  });

  it("returns 409 when prosecution team already assigned this round", async () => {
    mockRoundAccess(ROUND_BASE);
    const err = Object.assign(new Error(), {
      detail: "Key (round_id, p_team)=(r1, team1) already exists.",
    });
    mockDbQuery.mockRejectedValueOnce(err);
    const res = await request(app)
      .post(PAIRINGS_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/prosecution/i);
  });

  it("returns 409 when defense team already assigned this round", async () => {
    mockRoundAccess(ROUND_BASE);
    const err = Object.assign(new Error(), {
      detail: "Key (round_id, d_team)=(r1, team2) already exists.",
    });
    mockDbQuery.mockRejectedValueOnce(err);
    const res = await request(app)
      .post(PAIRINGS_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/defense/i);
  });
});

describe("PUT /api/organizer/tournament/:tournamentId/pairings/:pairingId", () => {
  it("returns 400 for invalid pairing UUID", async () => {
    mockAccess();
    const res = await request(app)
      .put(`${PAIRING_BASE_URL}/bad-uuid`)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(400);
  });

  it("returns 400 when fields missing", async () => {
    mockPairingAccess();
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({ prosectionID: TEAM_A });
    expect(res.status).toBe(400);
  });

  it("returns 400 when prosecution and defense are the same team", async () => {
    mockPairingAccess();
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_A,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(400);
  });

  it("returns 200 with the updated pairing on success", async () => {
    mockPairingAccess();
    const pairing = {
      pairing_id: PAIRING_ID,
      round_id: ROUND_ID,
      p_team: TEAM_A,
      d_team: TEAM_B,
      courtroom: COURTROOM_ID,
    };
    mockDbQuery.mockResolvedValueOnce({ rows: [pairing], rowCount: 1 } as any);
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(pairing);
  });

  it("returns 404 when the pairing does not exist", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({ prosectionID: TEAM_A, defenseID: TEAM_B, courtroomID: null });
    expect(res.status).toBe(404);
  });

  it("returns 409 when prosecution team already assigned this round", async () => {
    mockPairingAccess();
    const err = Object.assign(new Error(), {
      detail: "Key (round_id, p_team)=(r1, team1) already exists.",
    });
    mockDbQuery.mockRejectedValueOnce(err);
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/prosecution/i);
  });

  it("returns 409 when defense team already assigned this round", async () => {
    mockPairingAccess();
    const err = Object.assign(new Error(), {
      detail: "Key (round_id, d_team)=(r1, team2) already exists.",
    });
    mockDbQuery.mockRejectedValueOnce(err);
    const res = await request(app)
      .put(PAIRING_URL)
      .set(auth())
      .send({
        prosectionID: TEAM_A,
        defenseID: TEAM_B,
        courtroomID: COURTROOM_ID,
      });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/defense/i);
  });
});

describe("DELETE /api/organizer/tournament/:tournamentId/pairings/:pairingId", () => {
  it("returns 400 for invalid pairing UUID", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`${PAIRING_BASE_URL}/bad-uuid`)
      .set(auth());
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: PAIRING_ID }],
      rowCount: 1,
    } as any);
    const res = await request(app).delete(PAIRING_URL).set(auth());
    expect(res.status).toBe(204);
  });
});

// ─── Pairing scorers ──────────────────────────────────────────────────────────
const SCORER_ASSIGN_ID = "dddddddd-dddd-4ddd-bddd-dddddddddddd";

describe("GET /api/organizer/tournament/:tournamentId/pairings/:pairingId/scorers", () => {
  it("returns 200 with scorers", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app).get(`${PAIRING_URL}/scorers`).set(auth());
    expect(res.status).toBe(200);
  });
});

describe("POST /api/organizer/tournament/:tournamentId/pairings/:pairingId/scorers", () => {
  it("returns 400 when neither scorer_id nor paper_name provided", async () => {
    mockPairingAccess();
    const res = await request(app)
      .post(`${PAIRING_URL}/scorers`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 201 when assigning by scorer_id", async () => {
    mockPairingAccess();
    const assignment = {
      id: SCORER_ASSIGN_ID,
      pairing_id: PAIRING_ID,
      scorer_id: SCORER_ID,
    };
    mockDbQuery.mockResolvedValueOnce({
      rows: [assignment],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .post(`${PAIRING_URL}/scorers`)
      .set(auth())
      .send({ scorer_id: SCORER_ID });
    expect(res.status).toBe(201);
  });

  it("returns 201 when assigning by paper_name", async () => {
    mockPairingAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ tournament_id: TOURNAMENT_ID }],
        rowCount: 1,
      } as any) // resolve tournament from pairing
      .mockResolvedValueOnce({
        rows: [{ scorer_id: "ps-id-000-0000-0000-000000000000" }],
        rowCount: 1,
      } as any) // INSERT scorers (is_paper)
      .mockResolvedValueOnce({
        rows: [
          {
            assignment_id: SCORER_ASSIGN_ID,
            scorer_id: "ps-id-000-0000-0000-000000000000",
          },
        ],
        rowCount: 1,
      } as any); // INSERT assignment
    const res = await request(app)
      .post(`${PAIRING_URL}/scorers`)
      .set(auth())
      .send({ paper_name: "Judge Smith" });
    expect(res.status).toBe(201);
  });
});

describe("DELETE /api/organizer/tournament/:tournamentId/pairings/:pairingId/scorers/:assignment", () => {
  it("returns 400 for invalid assignment UUID", async () => {
    mockPairingAccess();
    const res = await request(app)
      .delete(`${PAIRING_URL}/scorers/bad-uuid`)
      .set(auth());
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // DELETE ballots
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ assignment_id: SCORER_ASSIGN_ID }],
      rowCount: 1,
    } as any); // DELETE assignment
    const res = await request(app)
      .delete(`${PAIRING_URL}/scorers/${SCORER_ASSIGN_ID}`)
      .set(auth());
    expect(res.status).toBe(204);
  });
});

// ─── Presider ─────────────────────────────────────────────────────────────────
describe("PUT /api/organizer/tournament/:tournamentId/pairings/:pairingId/presider", () => {
  it("returns 400 when assignment_id missing", async () => {
    mockPairingAccess();
    const res = await request(app)
      .put(`${PAIRING_URL}/presider`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 when assignment_id is invalid UUID", async () => {
    mockPairingAccess();
    const res = await request(app)
      .put(`${PAIRING_URL}/presider`)
      .set(auth())
      .send({ assignment_id: "bad-uuid" });
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: PAIRING_ID }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .put(`${PAIRING_URL}/presider`)
      .set(auth())
      .send({ assignment_id: SCORER_ASSIGN_ID });
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/organizer/tournament/:tournamentId/pairings/:pairingId/presider", () => {
  it("returns 204 on success", async () => {
    mockPairingAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .delete(`${PAIRING_URL}/presider`)
      .set(auth());
    expect(res.status).toBe(204);
  });
});

// ─── PATCH /format — witness count validation ─────────────────────────────────
describe("PATCH /api/organizer/tournament/:tournamentId/format — witness validation", () => {
  it("returns 400 when pWitnessesCalled exceeds available", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ case_format_id: "fmt1" }],
        rowCount: 1,
      } as any) // SELECT formatID
      .mockResolvedValueOnce({
        rows: [{ side: "P", name: "W1" }],
        rowCount: 1,
      } as any); // getWitnesses
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth())
      .send({ pWitnessesCalled: 5, dWitnessesCalled: null });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/P witnesses called exceeds/i);
  });

  it("returns 400 when dWitnessesCalled exceeds available", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ case_format_id: "fmt1" }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({
        rows: [{ side: "D", name: "W1" }],
        rowCount: 1,
      } as any);
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth())
      .send({ pWitnessesCalled: null, dWitnessesCalled: 5 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/D witnesses called exceeds/i);
  });

  it("returns 404 when format not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // getTournamentFormatId -> NotFoundError
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/format`)
      .set(auth())
      .send({ caseName: "C" });
    expect(res.status).toBe(404);
  });
});

// ─── PATCH /standings-config ──────────────────────────────────────────────────
describe("PATCH /api/organizer/tournament/:tournamentId/standings-config", () => {
  it("returns 400 when body missing", async () => {
    mockAccess();
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/standings-config`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ standings_config_id: null }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({ rows: [{ id: "sc1" }], rowCount: 1 } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/standings-config`)
      .set(auth())
      .send({ dsl: "(config (columns) (tiebreakers))" });
    expect(res.status).toBe(200);
  });

  it("returns 500 when upsert fails", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ standings_config_id: null }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // INSERT fails
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/standings-config`)
      .set(auth())
      .send({ dsl: "(config (columns) (tiebreakers))" });
    expect(res.status).toBe(500);
  });
});

// ─── PATCH /scoring-categories ────────────────────────────────────────────────
describe("PATCH /api/organizer/tournament/:tournamentId/scoring-categories", () => {
  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // DELETE fields
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any); // DELETE categories
    const res = await request(app)
      .patch(`/organizer/tournament/${TOURNAMENT_ID}/scoring-categories`)
      .set(auth())
      .send([]);
    expect(res.status).toBe(200);
  });
});

// ─── PUT /organizers ──────────────────────────────────────────────────────────
describe("PUT /api/organizer/tournament/:tournamentId/organizers", () => {
  const base = { name: "Bob", email: "b@c.com", role: "delegate" };

  it("returns 400 when id missing", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: base });
    expect(res.status).toBe(400);
  });

  it("returns 400 when id is invalid uuid", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: "not-a-uuid" } });
    expect(res.status).toBe(400);
  });

  it("returns 409 when organizer already joined", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: ORG_ID, has_joined: true } });
    expect(res.status).toBe(409);
  });

  it("returns 404 when organizer invite not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: ORG_ID, has_joined: false } });
    expect(res.status).toBe(404);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    const row = {
      id: ORG_ID,
      tournament_id: TOURNAMENT_ID,
      name: "Bob",
      email: "new@c.com",
    };
    mockDbQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 } as any);
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: ORG_ID, has_joined: false } });
    expect(res.status).toBe(200);
  });
});

// ─── DELETE /organizers — error cases ─────────────────────────────────────────
describe("DELETE /api/organizer/tournament/:tournamentId/organizers — error cases", () => {
  const base = { name: "Bob", email: "b@c.com", role: "delegate" };

  it("returns 400 when id is invalid uuid", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: "not-a-uuid" } });
    expect(res.status).toBe(400);
  });

  it("returns 404 when organizer not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { ...base, id: ORG_ID, has_joined: false } });
    expect(res.status).toBe(404);
  });
});

// ─── POST /organizers — 500 case ──────────────────────────────────────────────
describe("POST /api/organizer/tournament/:tournamentId/organizers — 500", () => {
  it("returns 500 when addOrganizer invite insert fails", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // SELECT auth
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // duplicate check
      .mockResolvedValueOnce(null); // INSERT throws DbError
    const res = await request(app)
      .post(`/organizer/tournament/${TOURNAMENT_ID}/organizers`)
      .set(auth())
      .send({ organizer: { name: "Bob", email: "b@c.com", role: "delegate" } });
    expect(res.status).toBe(500);
  });
});

// ─── PUT /courtrooms ──────────────────────────────────────────────────────────
describe("PUT /api/organizer/tournament/:tournamentId/courtrooms", () => {
  it("returns 400 when id or name missing", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ name: "Room 1" });
    expect(res.status).toBe(400);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    const row = { id: "c1", name: "Updated" };
    mockDbQuery.mockResolvedValueOnce({ rows: [row], rowCount: 1 } as any);
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ id: "c1", name: "Updated" });
    expect(res.status).toBe(200);
  });

  it("returns 404 when courtroom not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ id: "c1", name: "Updated" });
    expect(res.status).toBe(404);
  });
});

// ─── DELETE /courtrooms ───────────────────────────────────────────────────────
describe("DELETE /api/organizer/tournament/:tournamentId/courtrooms", () => {
  it("returns 400 when id missing", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 204 on success", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: "c1" }],
      rowCount: 1,
    } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ id: "c1" });
    expect(res.status).toBe(204);
  });

  it("returns 404 when courtroom not found", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/courtrooms`)
      .set(auth())
      .send({ id: "c1" });
    expect(res.status).toBe(404);
  });
});

// ─── PUT /teams ───────────────────────────────────────────────────────────────
describe("PUT /api/organizer/tournament/:tournamentId/teams", () => {
  const base = { name: "Eagles", coach_email: "c@d.com", code: "E" };

  it("returns 400 when id missing", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: base });
    expect(res.status).toBe(400);
  });

  it("returns 400 when id is invalid uuid", async () => {
    mockAccess();
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { ...base, id: "not-a-uuid" } });
    expect(res.status).toBe(400);
  });

  it("returns 409 when team name already exists", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: "other" }],
      rowCount: 1,
    } as any); // teamNameExists
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { ...base, id: ROUND_ID } });
    expect(res.status).toBe(409);
  });

  it("returns 404 when team not found", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // teamNameExists (no duplicate)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // SELECT team (not found)
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { ...base, id: ROUND_ID } });
    expect(res.status).toBe(404);
  });

  it("returns 200 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // teamNameExists
      .mockResolvedValueOnce({
        rows: [
          {
            id: ROUND_ID,
            tournament_id: TOURNAMENT_ID,
            name: base.name,
            code: base.code,
          },
        ],
        rowCount: 1,
      } as any) // getTeam
      .mockResolvedValueOnce({ rows: [{ coach_id: "u1" }], rowCount: 1 } as any) // joined owner
      .mockResolvedValueOnce({
        rows: [{ email: base.coach_email }],
        rowCount: 1,
      } as any) // owner email
      .mockResolvedValueOnce({
        rows: [{ id: ROUND_ID, tournament_id: TOURNAMENT_ID }],
        rowCount: 1,
      } as any) // SELECT team
      .mockResolvedValueOnce({
        rows: [{ id: ROUND_ID, team_id: ROUND_ID }],
        rowCount: 1,
      } as any) // UPDATE teams
      .mockResolvedValueOnce({
        rows: [{ coach_id: "u1" }],
        rowCount: 1,
      } as any); // SELECT coach
    const res = await request(app)
      .put(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ team: { ...base, id: ROUND_ID } });
    expect(res.status).toBe(200);
  });
});

// ─── DELETE /teams ────────────────────────────────────────────────────────────
describe("DELETE /api/organizer/tournament/:tournamentId/teams", () => {
  it("returns 400 when id missing", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({});
    expect(res.status).toBe(400);
  });

  it("returns 400 when id is invalid uuid", async () => {
    mockAccess();
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ id: "not-a-uuid" });
    expect(res.status).toBe(400);
  });

  it("returns 404 when team not found", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // ballots
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // presider assignments
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // team
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ id: ROUND_ID });
    expect(res.status).toBe(404);
  });

  it("returns 204 on success", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // ballots
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // presider assignments
      .mockResolvedValueOnce({ rows: [{ id: ROUND_ID }], rowCount: 1 } as any);
    const res = await request(app)
      .delete(`/organizer/tournament/${TOURNAMENT_ID}/teams`)
      .set(auth())
      .send({ id: ROUND_ID });
    expect(res.status).toBe(204);
  });
});

// ─── Coverage: bulk import / CSV export / awards / overview / roster columns ──

describe("POST /api/organizer/tournament/:tournamentId/import/scorers — coverage", () => {
  const url = `/organizer/tournament/${TOURNAMENT_ID}/import/scorers`;

  it("returns 400 when CSV is missing", async () => {
    mockAccess();
    const res = await request(app).post(url).set(auth()).send({});
    expect(res.status).toBe(400);
  });

  it("parses header/quoted fields, creates valid scorers, and reports invalid rows", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // valid scorer insert
      .mockResolvedValueOnce(null as any); // provider error for final valid row

    const csv = [
      "first_name,last_name,email",
      'Alice,"Smith, Jr",alice@example.com',
      ",Missing,missing@example.com",
      "Bad,Email,not-an-email",
      "DB,Failure,db@example.com",
    ].join("\n");

    const res = await request(app).post(url).set(auth()).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(1);
    expect(res.body.errors).toHaveLength(3);
  });

  it("accepts CSV without a header", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);
    const res = await request(app)
      .post(url)
      .set(auth())
      .send({ csv: "Alice,Smith,alice@example.com" });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(1);
  });
});

describe("POST /api/organizer/tournament/:tournamentId/import/teams — coverage", () => {
  const url = `/organizer/tournament/${TOURNAMENT_ID}/import/teams`;

  it("returns 400 when CSV is missing", async () => {
    mockAccess();
    const res = await request(app).post(url).set(auth()).send({});
    expect(res.status).toBe(400);
  });

  it("creates a team, defaults an empty code, and reaches the invitation-email branch", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // teamNameExists
      .mockResolvedValueOnce({
        rows: [
          {
            id: ROUND_ID,
            tournament_id: TOURNAMENT_ID,
            name: "Eagles",
            code: "Eagles",
          },
        ],
        rowCount: 1,
      } as any) // addTeam insert
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // auth lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // team invite
      .mockResolvedValueOnce({
        rows: [{ id: TOURNAMENT_ID, name: "Tournament" }],
        rowCount: 1,
      } as any); // async getTournament

    const csv = "name,coach_email,code\nEagles,coach@example.com,";
    const res = await request(app).post(url).set(auth()).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ created: 1, errors: [] });
    await new Promise(setImmediate);
  });

  it("reports missing names, bad emails, duplicates, and add-team failures", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [{ id: "existing" }], rowCount: 1 } as any) // duplicate row
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // nonduplicate
      .mockResolvedValueOnce(null as any); // addTeam fails

    const csv = [
      "name,coach_email,code",
      ",coach@example.com,X",
      "BadEmail,not-an-email,X",
      "Duplicate,dup@example.com,D",
      "Failure,fail@example.com,F",
    ].join("\n");
    const res = await request(app).post(url).set(auth()).send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(0);
    expect(res.body.errors).toHaveLength(4);
  });
});

describe("CSV export routes — coverage", () => {
  it("exports standings and covers wins, losses, ties, missing teams, and CSV escaping", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [{ standings_dsl: "dsl" }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({
        rows: [
          { id: "p", name: "=Alpha, Inc", code: 'A"1' },
          { id: "d", name: "Beta\nSchool", code: "@B" },
        ],
        rowCount: 2,
      } as any)
      .mockResolvedValueOnce({
        rows: [{ round_id: ROUND_ID, name: "Round 1" }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({
        rows: [
          {
            p_team_id: "p",
            d_team_id: "d",
            p_points: 10,
            d_points: 5,
            pairing_id: "x1",
            round_id: ROUND_ID,
            tiebreaker: null,
            presider_ballot: false,
          },
          {
            p_team_id: "p",
            d_team_id: "d",
            p_points: 4,
            d_points: 9,
            pairing_id: "x2",
            round_id: ROUND_ID,
            tiebreaker: null,
            presider_ballot: false,
          },
          {
            p_team_id: "p",
            d_team_id: "d",
            p_points: 7,
            d_points: 7,
            pairing_id: "x3",
            round_id: ROUND_ID,
            tiebreaker: null,
            presider_ballot: false,
          },
          {
            p_team_id: "missing-p",
            d_team_id: "missing-d",
            p_points: 1,
            d_points: 2,
            pairing_id: "x4",
            round_id: ROUND_ID,
            tiebreaker: null,
            presider_ballot: false,
          },
        ],
        rowCount: 4,
      } as any);

    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/standings`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.text).toContain("Ballots Won");
    expect(res.text).toContain("'=Alpha");
    expect(res.text).toContain('A""1');
  });

  it("returns 500 when standings data cannot be queried", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/standings`)
      .set(auth());
    expect(res.status).toBe(500);
  });

  it("exports rosters with custom values, null pronouns, missing fields, and escaped cells", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id: "year-id",
            tournament_id: TOURNAMENT_ID,
            position: 0,
            type: "int",
            column_name: "Year",
          },
          {
            id: "note-id",
            tournament_id: TOURNAMENT_ID,
            position: 1,
            type: "boolean",
            column_name: "Note",
          },
        ],
        rowCount: 2,
      } as any)
      .mockResolvedValueOnce({
        rows: [
          {
            team_name: "School, Inc",
            student_name: "=Alice",
            pronouns: null,
            custom_data: [
              { column_id: "year-id", value: 2027 },
              { column_id: "note-id", value: false },
            ],
          },
          {
            team_name: "Plain School",
            student_name: "Bob",
            pronouns: "he/him",
            custom_data: null,
          },
        ],
        rowCount: 2,
      } as any);

    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/rosters`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.text).toContain("School,Name,Pronoun,Year,Note");
    expect(res.text).toContain("2027,false");
    expect(res.text).toContain("'=Alice");
  });

  it("returns 404 when roster-column lookup fails", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce(null as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/rosters`)
      .set(auth());
    expect(res.status).toBe(404);
  });

  it("returns 500 when roster export query fails", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce(null as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/rosters`)
      .set(auth());
    expect(res.status).toBe(500);
  });

  it("exports results and falls back to Unknown for missing team/round names", async () => {
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce({
        rows: [{ id: "p", name: "Known Team", code: "K" }],
        rowCount: 1,
      } as any)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce({
        rows: [
          {
            p_team_id: "p",
            d_team_id: "missing",
            p_points: 8,
            d_points: 7,
            pairing_id: PAIRING_ID,
            round_id: "missing-round",
            tiebreaker: null,
            presider_ballot: false,
          },
        ],
        rowCount: 1,
      } as any);

    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/results`)
      .set(auth());
    expect(res.status).toBe(200);
    expect(res.text).toContain("Unknown,Known Team,Unknown,8,7");
  });

  it("returns 500 when results export data fails", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    const res = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/export/results`)
      .set(auth());
    expect(res.status).toBe(500);
  });
});

describe("award category routes — coverage", () => {
  const base = `/organizer/tournament/${TOURNAMENT_ID}/award-categories`;
  const CATEGORY_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

  it("lists award categories and handles database failure", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [
        {
          id: CATEGORY_ID,
          name: "Best Attorney",
          min_nominees: 1,
          max_nominees: 2,
        },
      ],
      rowCount: 1,
    } as any);
    expect((await request(app).get(base).set(auth())).status).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    expect((await request(app).get(base).set(auth())).status).toBe(500);
  });

  it.each([
    [{}, 400],
    [{ name: "A" }, 400],
    [{ name: "A", minNominees: -1, maxNominees: 1 }, 400],
    [{ name: "A", minNominees: 0, maxNominees: 0 }, 400],
    [{ name: "A", minNominees: 2, maxNominees: 1 }, 400],
  ])("validates create payload %#", async (body, status) => {
    mockAccess();
    const res = await request(app).post(base).set(auth()).send(body);
    expect(res.status).toBe(status);
  });

  it("creates an award category and returns 500 on provider DbError", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [
        {
          id: CATEGORY_ID,
          name: "Best Attorney",
          min_nominees: 1,
          max_nominees: 2,
        },
      ],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .post(base)
          .set(auth())
          .send({ name: " Best Attorney ", minNominees: 1, maxNominees: 2 })
      ).status,
    ).toBe(201);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    expect(
      (
        await request(app)
          .post(base)
          .set(auth())
          .send({ name: "A", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(500);
  });

  it("validates update id/payload and covers success, not-found, and DbError paths", async () => {
    mockAccess();
    expect(
      (
        await request(app)
          .put(`${base}/bad`)
          .set(auth())
          .send({ name: "A", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    expect(
      (
        await request(app)
          .put(`${base}/${CATEGORY_ID}`)
          .set(auth())
          .send({ name: "", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    expect(
      (
        await request(app)
          .put(`${base}/${CATEGORY_ID}`)
          .set(auth())
          .send({ name: "A" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: CATEGORY_ID, name: "A", min_nominees: 0, max_nominees: 1 }],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .put(`${base}/${CATEGORY_ID}`)
          .set(auth())
          .send({ name: "A", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    expect(
      (
        await request(app)
          .put(`${base}/${CATEGORY_ID}`)
          .set(auth())
          .send({ name: "A", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(404);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockRejectedValueOnce(new DbError("forced"));
    expect(
      (
        await request(app)
          .put(`${base}/${CATEGORY_ID}`)
          .set(auth())
          .send({ name: "A", minNominees: 0, maxNominees: 1 })
      ).status,
    ).toBe(500);
  });

  it("deletes an award category and handles invalid/not-found IDs", async () => {
    mockAccess();
    expect((await request(app).delete(`${base}/bad`).set(auth())).status).toBe(
      400,
    );

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ id: CATEGORY_ID }],
      rowCount: 1,
    } as any);
    expect(
      (await request(app).delete(`${base}/${CATEGORY_ID}`).set(auth())).status,
    ).toBe(204);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    expect(
      (await request(app).delete(`${base}/${CATEGORY_ID}`).set(auth())).status,
    ).toBe(404);
  });
});

describe("awards, overview, bounced emails, and roster-column routes — coverage", () => {
  it("returns awards and covers its database-error branch", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ student_id: "s1", rank: 1 }],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .get(`/organizer/tournament/${TOURNAMENT_ID}/awards`)
          .set(auth())
      ).status,
    ).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockRejectedValueOnce(new DbError("forced"));
    expect(
      (
        await request(app)
          .get(`/organizer/tournament/${TOURNAMENT_ID}/awards`)
          .set(auth())
      ).status,
    ).toBe(500);
  });

  it("returns bounced email addresses and defaults to [] on a null query", async () => {
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ email: "bad@example.com" }],
      rowCount: 1,
    } as any);
    const success = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/bounced-emails`)
      .set(auth());
    expect(success.status).toBe(200);
    expect(success.body).toEqual(["bad@example.com"]);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    const empty = await request(app)
      .get(`/organizer/tournament/${TOURNAMENT_ID}/bounced-emails`)
      .set(auth());
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual([]);
  });

  it("covers overview success, not-found, and DbError responses", async () => {
    const summaryRow = {
      teams_total: 0,
      teams_with_rosters: 0,
      teams_without_rosters: 0,
      teams_with_default_assignments: 0,
      teams_without_default_assignments: 0,
      teams_with_default_call_orders: 0,
      teams_without_default_call_orders: 0,
      teams_with_coaches: 0,
      teams_without_coaches: 0,
      rounds_total: 0,
      rounds_with_pairings: 0,
      rounds_without_pairings: 0,
      pairings_total: 0,
      pairings_with_scorers: 0,
      pairings_without_scorers: 0,
      pairings_with_presiders: 0,
      pairings_without_presiders: 0,
      pairings_with_courtrooms: 0,
      pairings_without_courtrooms: 0,
      courtrooms_double_booked: 0,
      pairings_in_double_booked_courtrooms: 0,
      ballots_submitted: 0,
      paper_ballots_awaiting_input: 0,
      scorers_total: 0,
      scorers_with_conflicts: 0,
    };
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [summaryRow],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .get(`/organizer/tournament/${TOURNAMENT_ID}/overview`)
          .set(auth())
      ).status,
    ).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    expect(
      (
        await request(app)
          .get(`/organizer/tournament/${TOURNAMENT_ID}/overview`)
          .set(auth())
      ).status,
    ).toBe(404);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockRejectedValueOnce(new DbError("forced"));
    expect(
      (
        await request(app)
          .get(`/organizer/tournament/${TOURNAMENT_ID}/overview`)
          .set(auth())
      ).status,
    ).toBe(500);
  });

  it("gets roster columns and handles missing-query results", async () => {
    const url = `/organizer/tournament/${TOURNAMENT_ID}/roster-columns`;
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ column_name: "Year", type: "int" }],
      rowCount: 1,
    } as any);
    expect((await request(app).get(url).set(auth())).status).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce(null as any);
    expect((await request(app).get(url).set(auth())).status).toBe(404);
  });

  it("validates, creates, detects duplicates, and handles DbError when adding roster columns", async () => {
    const url = `/organizer/tournament/${TOURNAMENT_ID}/roster-columns`;
    mockAccess();
    expect(
      (
        await request(app)
          .post(url)
          .set(auth())
          .send({ field: "   ", type: "int" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    expect(
      (
        await request(app)
          .post(url)
          .set(auth())
          .send({ field: "Year", type: "float" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    expect(
      (
        await request(app)
          .post(url)
          .set(auth())
          .send({ field: "Year", type: "int", read_only: "true" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce({
        rows: [{ column_name: "Year", type: "int", read_only: true }],
        rowCount: 1,
      } as any);
    const created = await request(app)
      .post(url)
      .set(auth())
      .send({ field: " Year ", type: "int", read_only: true });
    expect(created.status).toBe(201);
    expect(created.body.read_only).toBe(true);
    expect(mockDbQuery).toHaveBeenLastCalledWith(
      expect.stringContaining("INSERT INTO custom_roster_column_definitions"),
      [TOURNAMENT_ID, "int", "Year", true],
    );

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ column_name: "Year" }],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .post(url)
          .set(auth())
          .send({ field: "Year", type: "int" })
      ).status,
    ).toBe(409);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
      .mockResolvedValueOnce(null as any);
    expect(
      (
        await request(app)
          .post(url)
          .set(auth())
          .send({ field: "Year", type: "int" })
      ).status,
    ).toBe(500);
  });

  it("validates and covers success/conflict/not-found/DbError when updating roster columns", async () => {
    const url = `/organizer/tournament/${TOURNAMENT_ID}/roster-columns`;
    mockAccess();
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "", field: "Year", type: "int" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "Year", field: "Year", type: "float" })
      ).status,
    ).toBe(400);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ column_name: "YEAR", type: "string" }],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "Year", field: "YEAR", type: "string" })
      ).status,
    ).toBe(200);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ column_name: "Taken" }],
      rowCount: 1,
    } as any);
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "Year", field: "Taken", type: "int" })
      ).status,
    ).toBe(409);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "Year", field: "YEAR", type: "int" })
      ).status,
    ).toBe(404);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockRejectedValueOnce(new DbError("forced"));
    expect(
      (
        await request(app)
          .put(url)
          .set(auth())
          .send({ originalField: "Year", field: "YEAR", type: "int" })
      ).status,
    ).toBe(500);
  });

  it("validates and covers success/not-found/DbError when deleting roster columns", async () => {
    const url = `/organizer/tournament/${TOURNAMENT_ID}/roster-columns`;
    mockAccess();
    expect((await request(app).delete(url).set(auth()).send({})).status).toBe(
      400,
    );

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({
      rows: [{ column_name: "Year" }],
      rowCount: 1,
    } as any);
    expect(
      (await request(app).delete(url).set(auth()).send({ field: " Year " }))
        .status,
    ).toBe(204);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);
    expect(
      (await request(app).delete(url).set(auth()).send({ field: "Year" }))
        .status,
    ).toBe(404);

    mockDbQuery.mockReset();
    mockAccess();
    mockDbQuery.mockRejectedValueOnce(new DbError("forced"));
    expect(
      (await request(app).delete(url).set(auth()).send({ field: "Year" }))
        .status,
    ).toBe(500);
  });
});
