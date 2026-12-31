// The two interview rubrics + pure helpers. No server imports — safe in client
// components.
//
// These are TEMPLATES: fixed criteria with written anchors, identical for every
// candidate. An interviewer never edits the template — they fill in one instance
// of it for the candidate they're assigned, and that instance is their own row in
// `reviews` (unique on applicant + reviewer + kind).

import type { AiCheck } from "./ai-check";
import { ALL_MEMBER_ROLES, canInterviewRole } from "./access";
// Type-only, and deliberately so: ./history.ts imports the rubrics FROM here, so
// a value import would close a runtime cycle. The wire format is declared in one
// place regardless of which module owns the shape inside it.
import type { PriorRound } from "./history";
import type { InterviewRound } from "./rounds";
import { rubricMaxPoints, type Flag, type RubricCriterion, type Stage } from "./types";

/**
 * Roles allowed to interview.
 *
 * Re-exported from ./access rather than listed again here. This module used to
 * keep its own copy, and when interview scoring was opened to every member the
 * copy did not move: `canInterviewRole` said yes, this said no, and since this
 * was the check the routes ran FIRST, the widening had no effect at all. That is
 * the exact failure ./access.ts was written to end — one list, one predicate,
 * every gate reading the same one.
 */
export const INTERVIEWER_ROLES = ALL_MEMBER_ROLES;

export function canInterview(role?: string | null): boolean {
  return canInterviewRole(role);
}

// ── Kinds ────────────────────────────────────────────────────────────────────
// A review's `kind` is what says which ROUND it belongs to. The first and final
// rounds run the same two conversations, but they are stored under separate kinds
// rather than sharing `case`/`behavioral`, for two reasons:
//
//   1. The uniqueness key on `reviews` is (applicant, reviewer, kind). An exec who
//      interviews a candidate in the first round and again in the final would
//      otherwise overwrite their own first-round rubric on save — silently losing
//      the earlier score at exactly the moment both are worth comparing.
//   2. Final-round scores are exec-only. Keeping them under their own kinds means
//      the restriction is a filter on a column, not a join through the applicant's
//      current stage, so a candidate moving stages can never expose them.

export type ReviewKind = "screen" | InterviewKind;

export const INTERVIEW_KINDS = ["case", "behavioral", "final"] as const;
export type InterviewKind = (typeof INTERVIEW_KINDS)[number];

/**
 * The rubrics conducted in each round, in the order the console shows them.
 *
 * The first round runs two conversations and scores each on its own sheet. The
 * final round runs ONE — a group case, scored on a single sheet per candidate —
 * so it has a single kind rather than a final-round copy of the first round's
 * pair. That asymmetry is the club's, not an oversight: see SECOND_ROUND_RUBRIC.
 */
export const ROUND_KINDS: Record<InterviewRound, readonly InterviewKind[]> = {
  first_round: ["case", "behavioral"],
  final_round: ["final"],
};

export function isInterviewKind(v: unknown): v is InterviewKind {
  return typeof v === "string" && (INTERVIEW_KINDS as readonly string[]).includes(v);
}

/**
 * Which round a rubric belongs to — the inverse of ROUND_KINDS.
 *
 * Read off ROUND_KINDS rather than pattern-matched on the name. This used to
 * test `kind.startsWith("final_")`, which was true only as long as every
 * final-round kind happened to be spelled that way; the moment the round
 * collapsed to a single `final` kind that test answered "first_round" for the
 * one kind it exists to classify.
 */
export function roundOfKind(kind: InterviewKind): InterviewRound {
  return ROUND_KINDS.final_round.includes(kind) ? "final_round" : "first_round";
}

/** True when `kind` is one of the rubrics `round` actually runs. */
export function isKindInRound(kind: InterviewKind, round: InterviewRound): boolean {
  return ROUND_KINDS[round].includes(kind);
}

// ── Case rubric ──────────────────────────────────────────────────────────────
// Transcribed from "FA26 Case Rubric" — the sheet interviewers hold in the room.
// Five categories, each 0–3, totalling 15. The wording of every level is the
// club's, kept verbatim rather than tidied: an anchor only does its job if the
// printed sheet and the portal say exactly the same thing, and an interviewer who
// spots a difference between the two has to stop and work out which one governs.
export const CASE_RUBRIC: readonly RubricCriterion[] = [
  {
    key: "demeanor",
    label: "Demeanor",
    max: 3,
    anchor: "Relaxed, attentive and personable — listens, takes notes, composes their thoughts.",
    levels: [
      {
        min: 3, max: 3, label: "Exceeds Expectations",
        descriptor:
          "You appear relaxed and personable: (you listen, take notes, compose your thoughts, " +
          "and naturally convey your ideas)",
      },
      {
        min: 2, max: 2, label: "Meets Expectations",
        descriptor:
          "You appear attentive and personable, and show deficit in one area but succeed in the " +
          "rest (Is nervous, rush to speak, or struggle to outline ideas).",
      },
      {
        min: 1, max: 1, label: "Below Average",
        descriptor:
          "You appear attentive and personable, but you show deficits in some of the following: " +
          "(you are nervous, rush to speak, or struggle to outline ideas)",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "You appear flustered or unprepared: (you demonstrate a lack of listening skills, " +
          "struggle to organize and communicate thoughts, feeling of awkwardness)",
      },
    ],
  },
  {
    key: "problem_solving",
    label: "Problem Solving",
    max: 3,
    anchor: "Formulates the problem out loud, prioritises the real issues, breaks it into logical parts.",
    levels: [
      {
        min: 3, max: 3, label: "Exceeds Expectations",
        descriptor:
          "You formulate the problem out loud for the interviewer: (you describe and prioritize " +
          "the relevant issues, break the problem down into logical components, and consider the " +
          "implications of the case problem)",
      },
      {
        min: 2, max: 2, label: "Meets Expectations",
        descriptor:
          "You formulate the problem out loud for the interviewer but seem to have some issues " +
          "within your understanding.",
      },
      {
        min: 1, max: 1, label: "Below Average",
        descriptor:
          "You formulate the problem but don't say it outloud to the interviewer. Seems to have " +
          "some understanding of the issue.",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "You fail to formulate the problem (you demonstrate a lack of understanding of the " +
          "problem resulting in faulty assumptions and irrelevant points)",
      },
    ],
  },
  {
    key: "logic_and_communication",
    label: "Logic and Communication",
    max: 3,
    anchor: "Communicates a logical process: clarifying questions, missing information, stated assumptions.",
    levels: [
      {
        min: 3, max: 3, label: "Exceeds Expectations",
        descriptor:
          "You communicate a logical process for tackling the case problem: (you ask clarifying " +
          "questions, describe missing information, and articulate assumptions, and suggest " +
          "possible ways to collect missing data)",
      },
      {
        min: 2, max: 2, label: "Meets Expectations",
        descriptor:
          "You communicate a logical process for tackling the case problem but need to be more " +
          "clear or concise in your approach. (see the first column)",
      },
      {
        min: 1, max: 1, label: "Below Average",
        descriptor:
          "You communicate a logical process for tackling the case problem but need to be more " +
          "clear or concise in your approach. (see the first column)",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "You don't communicate a logical process: (you dont communicate your ideas clearly and " +
          "concisely, your line of reasoning is not able to be followed)",
      },
    ],
  },
  {
    key: "math_question",
    label: "Math Question",
    max: 3,
    anchor: "Performs the appropriate calculations on the relevant information, with little guidance.",
    levels: [
      {
        min: 3, max: 3, label: "Exceeds Expectations",
        descriptor:
          "You answer the questions correctly with little guidance: (you perform the appropriate " +
          "calculations with relevant information)",
      },
      {
        min: 2, max: 2, label: "Meets Expectations",
        descriptor:
          "You arrive at a solution but need guidance or have some miscalculations. " +
          "(see the first column)",
      },
      {
        min: 1, max: 1, label: "Below Average",
        descriptor:
          "You arrive at a solution but need guidance or have some miscalculations. Seems to " +
          "struggle a lot. (see the first column)",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "You don't come close to the solution: (you seem confused, don't perform the " +
          "appropriate calculations, solution is not relevant)",
      },
    ],
  },
  {
    key: "final_case_analysis",
    label: "Final Case Analysis",
    max: 3,
    anchor: "Closes with a logical, organised analysis that considers multiple perspectives, confidently but without arrogance.",
    levels: [
      {
        min: 3, max: 3, label: "Exceeds Expectations",
        descriptor:
          "You provide a strong analysis: (you approach the problem with logic and organization, " +
          "consider multiple perspectives, and you support your points with confidence and " +
          "without arrogance)",
      },
      {
        min: 2, max: 2, label: "Meets Expectations",
        descriptor: "You provide a solid analysis but lack some essential points: (see first column)",
      },
      {
        min: 1, max: 1, label: "Below Average",
        descriptor: "You provide a analysis but lack most essential points: (see first column)",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "You provide a weak analysis: (you do not know how to explain your thinking in a " +
          "logical and clear way, do not consider multiple perspectives and lack conviction or " +
          "confidence)",
      },
    ],
  },
] as const;

// ── Behavioral rubric ────────────────────────────────────────────────────────
// Transcribed from "FA26 Behavioral Rubric". Six categories totalling 17, and
// unlike the case rubric the categories are NOT worth the same: most cap at 2,
// but Goals caps at 4 and Competence at 5 — the sheet marks both "points are
// increased per box" and prints score ranges in place of single numbers. That is
// the club deciding a candidate's trajectory and their resume carry more weight
// than how they dressed, so the ceilings are part of the rubric's meaning and are
// modelled directly rather than flattened into a uniform scale.
//
// Each category is judged against two sub-questions (`prompts`) and the awarded
// score is the average of the two, as the sheet's score column says.
export const BEHAVIORAL_RUBRIC: readonly RubricCriterion[] = [
  {
    key: "understanding",
    label: "Understanding",
    max: 2,
    prompts: [
      "Do they understand CUBE consulting and our core values?",
      "Do they explain how they could benefit CUBE and how CUBE would benefit them?",
    ],
    anchor: "Understands the CUBE mission and consulting, and says why they fit with real reasons.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Deep understanding of CUBE mission. Explains why they would be a good fit for CUBE " +
          "based on relevant experiences and personal qualities/values",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "General understanding of CUBE mission and field of consulting. Explains why they " +
          "would be a good fit for CUBE.",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "No or wrong understanding of CUBE mission and field of consulting. Doesn't mention " +
          "why they are a good fit for CUBE.",
      },
    ],
  },
  {
    key: "goals",
    label: "Goals",
    max: 4,
    prompts: [
      "Do they have a clear commitment towards growth in our organization?",
      "Do they express desire to go above what is asked of them?",
    ],
    anchor: "Wants to grow into CUBE over years, not semesters, and to improve the club as well as themselves.",
    levels: [
      {
        min: 3, max: 4, label: "Exceeds Expectations",
        descriptor:
          "Clearly wants to grow into leadership positions and/or shows strong commitment beyond " +
          "internships. Would stay in CUBE for 1+ years. Desire to improve themselves and CUBE " +
          "in specific ways",
      },
      {
        min: 1, max: 2, label: "Meets Expectations",
        descriptor:
          "Wants to remain in CUBE but is not fully confident in their path. Would likely stay " +
          "in CUBE for a few semesters. Desire to improve themselves professionally/ in consulting",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "No good plan or their answers seem fake/ not aligned with their other answers. Seems " +
          "only interested in CUBE for building resume. Would likely leave CUBE after one semester",
      },
    ],
  },
  {
    key: "adaptability",
    label: "Adaptability",
    max: 2,
    prompts: [
      "Do they understand how to work in a team / how to lead?",
      "Do they provide examples showing flexibility within a team? What did they do to better the team?",
    ],
    anchor: "Understands flexibility and leadership, with examples naming their own contribution.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Gives in depth understanding of both flexibility and their own leadership. Gives " +
          "examples that highlight both the role of good teamwork and their specific " +
          "contributions/lessons learned",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Gives clear understanding of a productive team structure. Gives examples that " +
          "highlight good teamwork practices and their contributions",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "Doesn't understand how teams work productively. Examples given do not demonstrate " +
          "good leadership/teamwork",
      },
    ],
  },
  {
    key: "time_management",
    label: "Time Management",
    max: 2,
    prompts: [
      "How well do they manage time and set reasonable deadlines?",
      "Do they provide specific examples of effective time management?",
    ],
    anchor: "Time management that fits CUBE's standards, with CUBE realistically in the schedule.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Gives a balanced understanding of time management that fits CUBE's standards. CUBE " +
          "fits into schedule reasonably. Gives detailed, realistic and effective examples of " +
          "time management and prioritization",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Gives a good sign of knowing how to manage time but might need guidance in the " +
          "future. CUBE would not be a priority in applicant's schedule. Gives good but vague " +
          "examples of time management and prioritization",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "Gives a concerning display of what time management should look like. Gives inadequate " +
          "examples of time management. Likely would not have time for CUBE",
      },
    ],
  },
  {
    key: "presentation",
    label: "Presentation",
    max: 2,
    prompts: [
      "Are they able to remain confident under pressure?",
      "Are they likeable in a professional setting?",
    ],
    anchor: "Confident body language and professional dress; someone you enjoyed talking to.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Open and confident body language (good eye contact, strong posture, etc). " +
          "Professional dress. Was a pleasure to get to know and easy to talk to",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Reasonable body language, maybe a bit nervous. Somewhat appropriate dress. Was a nice " +
          "person to talk to",
      },
      {
        min: 0, max: 0, label: "Unacceptable Answer",
        descriptor:
          "Extremely annoying or otherwise inappropriate body language. Inappropriate dress. " +
          "Clearly rude",
      },
    ],
  },
  {
    key: "competence",
    label: "Competence",
    max: 5,
    prompts: [
      "Can they clearly organize and present their thoughts?",
      "Can they think on the spot and adapt to challenging questions?",
    ],
    anchor:
      "Scored on the resume-review questions: articulate and organised, with experience that " +
      "sounds real and would carry over into CUBE.",
    levels: [
      {
        min: 4, max: 5, label: "Exceeds Expectations",
        descriptor:
          "Exceptionally articulate, clear, organized speech. You are confident their experiences " +
          "are real and would carry over into CUBE",
      },
      {
        min: 2, max: 3, label: "Meets Expectations",
        descriptor:
          "Articulate, clear, throughout interview. Adequately answers questions and experience " +
          "sounds real",
      },
      {
        min: 0, max: 1, label: "Unacceptable Answer",
        descriptor:
          "Not articulate, clear, or organized. Trouble answering questions or not confident in " +
          "their experiences",
      },
    ],
  },
] as const;

/**
 * The behavioral interview script, in the order it is asked.
 *
 * Carried here beside the rubric because the two only make sense together: each
 * question names the category it feeds, and an interviewer scoring "Goals"
 * without having asked question 4 is scoring a conversation that never happened.
 * `category` is a rubric key, or null for the questions the sheet marks as
 * unscored.
 */
export type BehavioralQuestion = {
  n: number;
  text: string;
  category: string | null;
  /** Interviewer prepares this one from the resume before the interview starts. */
  resumeReview?: boolean;
};

export const BEHAVIORAL_QUESTIONS: readonly BehavioralQuestion[] = [
  {
    n: 1,
    text: "Tell me about yourself and why you applied to CUBE. (Also ask any questions you may have about their resume)",
    category: "understanding",
  },
  {
    n: 2,
    text: "Ask a question about a point on their resume that would demonstrate Business or Engineering ability.",
    category: "competence",
    resumeReview: true,
  },
  {
    n: 3,
    text: "Ask a question about a point on their resume that would demonstrate their Leadership qualities and abilities. Try to evaluate if they are committed in that activity or organization (can ask followup questions).",
    category: "competence",
    resumeReview: true,
  },
  {
    n: 4,
    text: "How do you envision your progression in our organization, how long are you planning to stay active, what positions would you like to have?",
    category: "goals",
  },
  {
    n: 5,
    text: "Tell us about when you encountered a sudden change working on a project or team. How did that impact you and how did you adapt to the situation?",
    category: "adaptability",
  },
  {
    n: 6,
    text: "What is your schedule looking like this semester and how do you plan to manage time? Provide us with an example of how you have handled time management.",
    category: "time_management",
  },
  {
    n: 7,
    text: "Teach me a concept from one of your classes in 1 minute or less / FUN QUESTIONS",
    category: "presentation",
  },
  {
    n: 8,
    text: "Do you have a specific leaning towards business projects or more technical projects? This is for internal use only, and you will not be scored on your answer.",
    category: null,
  },
  { n: 9, text: "Do you have any questions for us?", category: null },
] as const;

// ── Second-round rubric ──────────────────────────────────────────────
// Transcribed from "FA26 Second Round Rubric" — the single sheet the final round
// is scored on, one copy per candidate.
//
// It is not a final-round edition of the first round's two sheets, and the
// difference is the point. The final round is a GROUP case: several candidates
// work one problem together and pitch it, and every category here is about how a
// person behaved among other people — whether they brought the group along, made
// room for quieter teammates, held their position under challenge. That cannot be
// scored on a rubric written for one candidate alone in a room with two
// interviewers, which is why the club wrote a new sheet rather than reusing the
// old two.
//
// Six categories, each 0–2 in half-point steps, totalling 12. The half-steps are
// the sheet's own — it prints five columns (2 / 1.5 / 1 / 0.5 / 0) rather than the
// first round's four whole numbers — so SCORE_STEP is load-bearing here in a way
// it only used to be for the behavioral average.
//
// Wording is the club's, kept verbatim rather than tidied, for the same reason
// the first-round sheets are: an interviewer holding the paper and an interviewer
// reading the portal have to be looking at the same words, and one who spots a
// difference has to stop and work out which of the two governs.
export const SECOND_ROUND_RUBRIC: readonly RubricCriterion[] = [
  {
    key: "process_structure",
    label: "Process/Structure",
    max: 2,
    prompts: ["Do they communicate a logical process to tackle the case?"],
    anchor: "Communicates a logical process, asks clarifying questions, articulates their thinking.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Communicates a very logical process, asks insightful clarifying questions, and " +
          "clearly articulates their thinking process.",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Communicates a logical process and asks clarifying questions but could be slightly " +
          "more concise and more confident in their approach.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Communicates a logical process but lacks clarity, repeats themselves, lacks or " +
          "conciseness in their approach; asks some questions.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor:
          "Communicates a partially logical process but misses key steps, misinterprets the " +
          "data or lacks clarity; minimal questioning.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor:
          "Does not communicate a logical process, fails to ask clarifying questions, and does " +
          "not show a clear thinking process.",
      },
    ],
  },
  {
    key: "communication",
    label: "Communication",
    max: 2,
    prompts: ["Are they able to effectively express and communicate their ideas to their group?"],
    anchor: "Gets their ideas across to the group and makes sure the group actually follows.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Actively participates in group discussion, ensuring others understand their thought " +
          "process, and adapts communication style as needed.",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Expresses ideas clearly most of the time, with minor difficulties in helping others " +
          "understand.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Expresses ideas but has some difficulty getting others to understand their points or " +
          "interrupts teammates at times.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor:
          "Occasionally expresses ideas but often lacks clarity, resulting in misunderstandings/ " +
          "doesn’t pay close attention to teammates ideas.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor:
          "Does not participate in group discussion or only seeks to move the group along " +
          "without ensuring understanding (groupthink).",
      },
    ],
  },
  {
    key: "presentation",
    label: "Presentation",
    max: 2,
    prompts: ["Can they clearly organize and present their thoughts?"],
    anchor: "Articulate and organised through the discussion and the presentation; projects.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Exceptionally articulate, clear, and organized throughout the discussion and " +
          "presentation. Vocally projects during conclusion and brainstorming.",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Generally articulate, clear, and organized with minor lapses in communication during " +
          "presentation and group brainstorming.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Clear in parts but lacks organization or coherence at times or lacks some confidence " +
          "in demeanor and vocal projection.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor:
          "Often unclear, unorganized, and lacks coherence in the presentation, or relies on " +
          "others for backup during presentation.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor:
          "Not articulate, clear, or organized; presentation is hard to follow or doesn’t " +
          "present at all.",
      },
    ],
  },
  {
    key: "competency",
    label: "Competency",
    max: 2,
    prompts: ["Do they have interesting points and bring valuable insight?"],
    anchor: "Insight beyond the data handed to them, and holds up under feedback.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Considers multiple factors, and outside context beyond the provided data and " +
          "demonstrates deep understanding and insight. Confidently responds to feedback and " +
          "questions",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Shows valuable insights and considers some factors beyond the provided data. Takes a " +
          "little time to respond back to questions or feedback.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor: "Provides some valuable insights but is mostly limited to the given data.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor:
          "Limited insights based on provided data; little to no deeper analysis or wrong " +
          "analysis at times.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor: "Examines data but fails to draw logical conclusions or insights.",
      },
    ],
  },
  {
    key: "teamwork",
    label: "Teamwork",
    max: 2,
    prompts: [
      "Do they work well in a team?",
      "Do they contribute to overall team efficiency?",
    ],
    anchor: "Knows when to talk and when to listen; makes the group faster, not slower.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Understands when to provide input and when to listen, actively contributes to team " +
          "efficiency and promotes collaboration.",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Shows good understanding of teamwork dynamics but contributes minimally to improving " +
          "efficiency.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Demonstrates general understanding of teamwork but does not positively impact " +
          "efficiency.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor: "Occasionally hinders productivity with poor teamwork behavior and interruptions.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor:
          "Does not understand team dynamics and actively hinders productivity by not providing " +
          "any contributions or attempting individual and overtaking work only.",
      },
    ],
  },
  {
    key: "pitch",
    label: "Pitch",
    max: 2,
    prompts: [
      "Are they able to present information in an organized way?",
      "Do they make sure everyone talks in the final pitch?",
    ],
    anchor: "Strong, organised analysis in the pitch — and shares the floor while giving it.",
    levels: [
      {
        min: 2, max: 2, label: "Exceeds Expectations",
        descriptor:
          "Provides strong analysis with good organization and ensures balanced participation " +
          "among group members.",
      },
      {
        min: 1.5, max: 1.5, label: "Slightly Exceeds Expectations",
        descriptor:
          "Strong analysis with minor organizational issues or weaker analysis with good " +
          "organization; attempts to ensure participation.",
      },
      {
        min: 1, max: 1, label: "Meets Expectations",
        descriptor:
          "Provides strong analysis with no organization, or weak analysis with some " +
          "organization; uneven participation.",
      },
      {
        min: 0.5, max: 0.5, label: "Slightly Below Expectations",
        descriptor:
          "Weak analysis and little organization; presentation dominated by one or two " +
          "individuals.",
      },
      {
        min: 0, max: 0, label: "Below Expectations",
        descriptor:
          "Provides weak analysis, no organization, and presentation dominated by an individual " +
          "with minimal group involvement.",
      },
    ],
  },
] as const;

/**
 * The Room Score — the second-round sheet's A–F grade for the GROUP.
 *
 * Reference only. It is displayed beside the rubric so an interviewer scoring in
 * the portal is reading the same sheet they are holding, but it is NOT stored,
 * and that is a deliberate limit rather than an omission: a room score describes
 * the room, not the candidate, and `reviews` has exactly one axis — one applicant,
 * one reviewer, one kind. Writing a group grade onto each of five candidates'
 * rows would store the same fact five times and invite five different answers to
 * it. Giving it a home of its own needs a group/room entity that the schema does
 * not have yet; until then it lives on the paper sheet in the candidate folder,
 * and interviewers who want it in the portal put it in their notes.
 */
export const ROOM_SCORE_BANDS: readonly { grade: string; descriptor: string }[] = [
  {
    grade: "A",
    descriptor:
      "Group has amazing chemistry, energy together, actively collaborates with each other and " +
      "can reach a cohesive conclusion in the given time limit",
  },
  {
    grade: "B",
    descriptor:
      "Group has a good dynamic, works well together to solve the case, has one or two " +
      "individuals that stand out a little more than each other.",
  },
  {
    grade: "C",
    descriptor: "Group reaches conclusion but needs some guidance and does surface level case solving",
  },
  {
    grade: "D",
    descriptor:
      "Group almost has no evidence of collaboration with one person fully dominating the casing " +
      "or the entire group willing to not participate",
  },
  {
    grade: "F",
    descriptor: "Group does not reach a conclusion, frequent arguments, or no attempts at any teamwork.",
  },
] as const;

// Each round scores its own sheets. The first round's two rubrics are the ones
// that stayed; the final round used to reuse them under `final_case` and
// `final_behavioral` and now runs a single group-case sheet instead, because the
// conversation it scores is a different conversation — several candidates on one
// problem rather than one candidate across two rooms.
export const INTERVIEW_RUBRICS: Record<InterviewKind, readonly RubricCriterion[]> = {
  case: CASE_RUBRIC,
  behavioral: BEHAVIORAL_RUBRIC,
  final: SECOND_ROUND_RUBRIC,
};

export const KIND_LABEL: Record<InterviewKind, string> = {
  case: "Case",
  behavioral: "Behavioral",
  final: "Second Round",
};

// ── Bottom-line recommendation ───────────────────────────────────────────────
export const RECOMMENDATIONS = [
  { key: "strong_yes", label: "Strong yes" },
  { key: "yes", label: "Yes" },
  { key: "no", label: "No" },
  { key: "strong_no", label: "Strong no" },
] as const;

export type Recommendation = (typeof RECOMMENDATIONS)[number]["key"];

export function isRecommendation(v: unknown): v is Recommendation {
  return RECOMMENDATIONS.some((r) => r.key === v);
}

/**
 * Which way a recommendation points: `1` for advance, `-1` for reject.
 *
 * The four keys are two calls at two intensities, and it is the CALL that
 * matters when interviewers disagree. A strong yes beside a yes is two people
 * agreeing with different enthusiasm; a yes beside a no is two people who
 * watched the same interview and reached opposite conclusions, and only the
 * second is a decision somebody still has to make.
 */
export function recommendationSide(rec: Recommendation): 1 | -1 {
  return rec === "strong_yes" || rec === "yes" ? 1 : -1;
}

// ── The filled-in rubric an interviewer owns ─────────────────────────────────
export type RubricEntry = {
  kind: InterviewKind;
  /** Just `{ total }` — see SCORE_KEY. */
  scores: Record<string, number>;
  notes: string;
  recommendation: Recommendation | null;
  weighted_total: number;
  updated_at?: string;
};

// ── What an interviewer submits ──────────────────────────────────────────────
// One number: the total off the paper sheet.
//
// The scoring itself happens on the rubric in the candidate's Drive folder — that
// PDF is the club's document, it is what interviewers mark up in the room, and it
// is where the per-category judgements live. The portal deliberately does not ask
// for those categories a second time. Re-keying five or six numbers that already
// exist on paper is transcription work that earns nothing, and it invites the
// worse failure: a portal total that disagrees with the sheet it was copied from.
//
// So the rubric is REFLECTED here — every category, ceiling and level description
// is in CASE_RUBRIC / BEHAVIORAL_RUBRIC above and rendered next to the input, so
// an interviewer can see exactly what they are scoring out of and what each band
// means — but the thing that is STORED is the one number they wrote at the bottom.

/** The single key `reviews.scores` carries for an interview rubric. */
export const SCORE_KEY = "total";

/**
 * The finest slice of a point an interviewer may award: a half.
 *
 * Halves are not a nicety here, they fall out of the rubrics. The behavioral
 * sheet's score column reads "the average of both questions", and the average of
 * a 2 and a 1 is 1.5 — under whole numbers the interviewer has to round, and the
 * sheet gives no rule for which way, so the same interview totals differently
 * depending on who is holding the pen.
 *
 * The second-round sheet then made halves explicit rather than emergent: it
 * prints five columns, 2 / 1.5 / 1 / 0.5 / 0, so a half is a band an interviewer
 * ticks directly and a whole-number-only total would be unable to record most of
 * the sheet's own scores.
 */
export const SCORE_STEP = 0.5;

/**
 * A score that lands on a half-point boundary.
 *
 * `v * 2` is exact for any legitimate value because 0.5 is a dyadic rational, so
 * this needs no epsilon — and a value that arrived with float noise (2.7000000000000002)
 * fails, which is what we want: it did not come from a rubric.
 */
function isHalfStep(v: number): boolean {
  return Number.isFinite(v) && Number.isInteger(v * 2);
}

/** The highest score this rubric can award: case 15, behavioral 17, second round 12. */
export function rubricMax(kind: InterviewKind): number {
  return rubricMaxPoints(INTERVIEW_RUBRICS[kind]);
}

/** The submitted total, or null when this rubric has not been scored yet. */
export function submittedTotal(
  kind: InterviewKind,
  scores: Record<string, number> | null | undefined
): number | null {
  const v = scores?.[SCORE_KEY];
  if (typeof v !== "number" || !isHalfStep(v)) return null;
  return v >= 0 && v <= rubricMax(kind) ? v : null;
}

/**
 * A rubric counts as complete once it carries a total within 0..max, on a
 * half-point boundary.
 *
 * Not coerced, and deliberately so. `Number(null)` and `Number("")` are both 0,
 * and 0 is a real total on these sheets — every category "Unacceptable Answer" —
 * rather than "not yet scored". Coercing would let an untouched form submit as a
 * scored zero, which is the harshest possible review and indistinguishable from a
 * blank one.
 */
export function isComplete(kind: InterviewKind, scores: Record<string, number>): boolean {
  return submittedTotal(kind, scores) !== null;
}

// ── Wire format ──────────────────────────────────────────────────────────────
// The exact shape GET /api/recruitment/interview returns. Declared here (the pure
// module) so the server layer and the client components can't drift apart.
//
// Note what is absent: the Drive file id. The client addresses a resume by
// APPLICANT id, and `myRubrics` — the only thing it may WRITE — is still only
// ever the viewer's own row.
//
// What is deliberately NOT absent any more: the rest of the panel's scores and
// notes. Both are carried, for everyone who can see the round. See `panelNotes`.

export type ResumeInfo = {
  name: string | null;
  mime: string | null;
  /** email | name | token | fuzzy | manual — "fuzzy" is worth spot-checking. */
  match: string | null;
  linkedAt: string | null;
};

export type Candidate = {
  id: string;
  name: string;
  email: string;
  year?: string;
  major?: string;
  college?: string;
  stage: Stage;
  resume: ResumeInfo | null;
  /** Provisioned Drive folder (resume + rubric docs + notes), when one exists.
   *  A URL only — the folder id stays server-side, same posture as `resume`. */
  driveFolderUrl?: string | null;
  /** Interviewers on THIS ROUND's panel for this candidate (lowercased emails).
   *  A first-round panel and a final-round panel are separate rows. */
  panel: string[];
  assignedToMe: boolean;
  /** Only the active round's kinds are ever populated; the others stay null. */
  myRubrics: Record<InterviewKind, RubricEntry | null>;
  /** How many panelists have completed each rubric — a count only, no scores. */
  completed: Record<InterviewKind, number>;
  /** Every interviewer's submitted total for this candidate, in this round. */
  panelScores?: PanelScore[];
  /**
   * What every interviewer WROTE about this candidate in this round.
   *
   * Carried for the same reason the scores are, and the argument is the same
   * one: two people interview a candidate together and then talk about them in
   * the hallway. Hiding the notes never made the room blind, it only meant the
   * third person — the exec deciding, the interviewer taking the final round
   * after someone else took the first — had the number without the sentence
   * that explains it. A 9/15 with "froze on the maths but recovered and drove
   * the recommendation" is a different candidate from a bare 9/15.
   *
   * Not gated beyond the round, because the ROUND is the gate: the first round
   * is open to every member who can see recruiting, the final round is exec and
   * nobody else, and that check happens before this is ever assembled.
   */
  panelNotes?: PanelNote[];
  /**
   * What this candidate was already scored, in the rounds BEFORE this one —
   * oldest first, so a final-round card reads written, then first round.
   *
   * A round used to end and take its numbers with it. The panel about to decide
   * an offer saw one group case out of 12 and nothing else: not the case and
   * behavioral totals that advanced this person, not the written marks under
   * those. Every score the club has recorded is relevant to the last decision it
   * makes, and this is how they reach it.
   *
   * Read-only in every direction, and it has to be — a prior round's rubric
   * belongs to the round that ran it, and `myRubrics` stays the only thing this
   * console can write. See ./history.ts.
   */
  history?: PriorRound[];
  /**
   * Red/green flags filed on this person, so the board can show them beside the
   * name like the written console and the decision queue do.
   *
   * Flags are club-wide by design: any member may file one, and every member who
   * can see a candidate can see what was said about them. Carrying them here is
   * what makes that true on the LAST screen where it matters — an interviewer
   * walking into the room should not be the only person who never saw that two
   * people raised a concern.
   */
  flags: Flag[];
  /** The written application's AI-writing check (lib/ai-check.ts), so the flag
   *  follows the candidate into the interview rounds. */
  aiCheck?: AiCheck | null;
};

/**
 * One interviewer's submitted total for one rubric, as shown to everyone who can
 * see the round. Reading a score is open; writing one is still only ever your own
 * row (`myRubrics`).
 */
export type PanelScore = {
  reviewer: string;
  kind: InterviewKind;
  total: number;
  recommendation: string | null;
};

/**
 * One interviewer's written notes on one rubric.
 *
 * Separate from `PanelScore` rather than a field on it, because notes and a
 * score do not arrive together. Somebody writes up the conversation straight
 * after the room and fills the total in later off the paper sheet — those notes
 * are the most useful thing on the screen in the hours between, and a shape
 * that could only carry them alongside a submitted total would throw them away
 * exactly then. `total` is null in that window, and says so.
 */
export type PanelNote = {
  reviewer: string;
  kind: InterviewKind;
  notes: string;
  /** Null until they have entered the number from the sheet. */
  total: number | null;
  recommendation: string | null;
  /** When the row was written, for ordering and for "is this from today". */
  at?: string | null;
};

/** The shape `panelNotesFrom` reads. A review row, however it was fetched. */
export type NoteSource = {
  reviewer_email: string;
  kind: string;
  scores?: Record<string, number> | null;
  notes?: string | null;
  recommendation?: string | null;
  created_at?: string | null;
};

/**
 * Turn review rows into the notes the console shows, dropping the ones that say
 * nothing.
 *
 * Two rules, and both are the reason this is a function rather than three lines
 * inside the store's loop:
 *
 *   · A row with no submitted score STILL yields a note. Scores and notes do
 *     not arrive together — the write-up happens straight after the room, the
 *     number gets transcribed off the paper sheet later — and a filter keyed on
 *     the score would throw the notes away exactly in the window where they are
 *     the only thing anyone has.
 *
 *   · A row whose notes are blank or whitespace yields nothing. Every rubric
 *     row has a notes column; most of them are empty, and an interviewer listed
 *     under "what the panel wrote" with nothing under their name reads as a
 *     failure to load rather than as a choice not to write.
 *
 * Rows outside `kinds` are dropped, which is what keeps one round's notes out
 * of another round's board.
 */
export function panelNotesFrom(
  rows: readonly NoteSource[],
  kinds: readonly InterviewKind[]
): PanelNote[] {
  const out: PanelNote[] = [];
  for (const row of rows) {
    const kind = row.kind as InterviewKind;
    if (!kinds.includes(kind)) continue;

    const notes = (row.notes ?? "").trim();
    if (!notes) continue;

    out.push({
      reviewer: String(row.reviewer_email).toLowerCase(),
      kind,
      notes,
      total: submittedTotal(kind, row.scores ?? {}),
      recommendation: row.recommendation ?? null,
      at: row.created_at ?? null,
    });
  }
  return out;
}

/**
 * The panel's standing on one candidate: the mean total per rubric, and the sum
 * of those means out of the round's combined maximum.
 *
 * A MEAN per rubric rather than a sum across people — two interviewers scoring
 * the same case produce one case score, not a doubled one — and the two rubrics
 * are then ADDED, because they measure different things and their sheets total
 * separately (15 + 17).
 *
 * `total` stays null until every rubric in the round has at least one score. A
 * partial sum shown against the full maximum is actively misleading: a strong
 * candidate with only the case in reads as 12/32, which looks like a rejection.
 */
export function panelStanding(
  scores: readonly PanelScore[] | undefined,
  kinds: readonly InterviewKind[]
): {
  perKind: {
    kind: InterviewKind;
    mean: number | null;
    n: number;
    max: number;
    /** Distinct recommendations recorded on THIS rubric, in RECOMMENDATIONS order. */
    recs: Recommendation[];
  }[];
  total: number | null;
  max: number;
  submissions: number;
  /** True when the recommendations recorded do not all agree — across the two
   *  rubrics, or between two interviewers on the same one. */
  split: boolean;
} {
  const perKind = kinds.map((k) => {
    const rows = (scores ?? []).filter((s) => s.kind === k);
    const totals = rows.map((s) => s.total);
    const mean = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
    const present = new Set(rows.map((r) => r.recommendation).filter(Boolean) as string[]);
    return {
      kind: k,
      mean,
      n: totals.length,
      max: rubricMax(k),
      // Ordered by RECOMMENDATIONS rather than by insertion, so "Strong yes /
      // No" always reads best-to-worst regardless of who submitted first.
      recs: RECOMMENDATIONS.filter((r) => present.has(r.key)).map((r) => r.key),
    };
  });
  const scored = perKind.filter((p) => p.mean !== null);
  const allRecs = new Set(perKind.flatMap((p) => p.recs));
  return {
    perKind,
    total: scored.length === kinds.length ? scored.reduce((a, p) => a + (p.mean ?? 0), 0) : null,
    max: perKind.reduce((a, p) => a + p.max, 0),
    submissions: perKind.reduce((a, p) => a + p.n, 0),
    split: allRecs.size > 1,
  };
}

// ── Ordering the board ───────────────────────────────────────────────────────

export type BoardOrder = "name" | "score" | "split";

/**
 * How badly the panel disagrees about a candidate.
 *
 *   2  someone said yes and someone said no — the recommendations point in
 *      opposite DIRECTIONS, across the two rubrics or between two interviewers
 *      on the same one.
 *   1  they differ only in degree: a strong yes beside a yes.
 *   0  everyone recorded so far agrees, or only one person has.
 *
 * Two levels rather than one because they mean different things to the person
 * working the list. A 2 is an unresolved decision — the notes have to be read,
 * because the mean of a yes and a no is a number nobody argued for. A 1 is a
 * shade of agreement and needs nothing.
 */
export function splitSeverity(recs: readonly Recommendation[]): 0 | 1 | 2 {
  const distinct = new Set(recs);
  if (distinct.size < 2) return 0;
  const sides = new Set([...distinct].map(recommendationSide));
  return sides.size > 1 ? 2 : 1;
}

/**
 * Order the board for a human working through it.
 *
 * `name` is the default and stays PURELY alphabetical, because it is what the
 * console is for most of the time: an interviewer with a name in their head
 * looking it up. Anything that tiers the list — scored above unscored, say —
 * makes that lookup a scan.
 *
 * The other two orders are the opposite job, done after the interviews: the exec
 * deciding who advances. Both put the candidates with nothing recorded at the
 * bottom, since neither question ("who scored highest", "who is contested") has
 * an answer for them, and both fall back to name so the order is stable rather
 * than whatever the rows arrived in.
 *
 * A candidate whose panel has filled in only one of the two rubrics sorts below
 * every fully-scored one regardless of that single score, for the same reason
 * `panelStanding` refuses to total them: half a rubric against the round's full
 * maximum reads as a weak candidate, and ranking on it would place a strong one
 * near the bottom.
 */
export function sortBoard(
  candidates: readonly Candidate[],
  kinds: readonly InterviewKind[],
  order: BoardOrder = "name"
): Candidate[] {
  const byName = (a: Candidate, b: Candidate) => a.name.localeCompare(b.name);
  const out = [...candidates];
  if (order === "name") return out.sort(byName);

  // Computed once per candidate rather than inside the comparator, which sees
  // each row O(log n) times.
  const standing = new Map(
    candidates.map((c) => {
      const st = panelStanding(c.panelScores, kinds);
      return [c.id, { st, severity: splitSeverity(st.perKind.flatMap((p) => p.recs)) }];
    })
  );

  out.sort((a, b) => {
    const x = standing.get(a.id)!;
    const y = standing.get(b.id)!;
    if (order === "split") {
      if (x.severity !== y.severity) return y.severity - x.severity;
      // Within one severity, the further along the panel is, the more the row is
      // worth looking at — a lone yes is not yet a disagreement waiting to happen.
      if (x.st.submissions !== y.st.submissions) return y.st.submissions - x.st.submissions;
      return byName(a, b);
    }
    // Score. Null totals are partials, not zeros, so they sink rather than
    // sorting as the worst candidates in the round.
    const xt = x.st.total;
    const yt = y.st.total;
    if (xt !== null && yt !== null && xt !== yt) return yt - xt;
    if ((xt === null) !== (yt === null)) return xt === null ? 1 : -1;
    if (x.st.submissions !== y.st.submissions) return y.st.submissions - x.st.submissions;
    return byName(a, b);
  });
  return out;
}

// ── The rows the console draws ───────────────────────────────────────────────

/** One row of the board: a candidate and their place in the current order. */
export type BoardRow = { candidate: Candidate; position: number };

/**
 * Rank a candidate against the search query. Higher is better; -1 means
 * "don't show". A full-name prefix beats a first/last-name prefix, which beats
 * a loose substring — so typing "jo" puts Jordan above someone whose email
 * merely contains "jo".
 */
function queryRank(c: Candidate, q: string): number {
  const name = c.name.toLowerCase();
  const email = c.email.toLowerCase();
  if (name.startsWith(q)) return 3;
  if (name.split(/\s+/).some((t) => t.startsWith(q))) return 2;
  if (email.startsWith(q)) return 2;
  if (name.includes(q) || email.includes(q)) return 1;
  return -1;
}

/**
 * The board as the console draws it: sorted, NUMBERED, then searched.
 *
 * The numbering is why this is one function rather than a sort the component
 * indexes afterwards. A position is a place in the ranking — "we're taking the
 * top 20 and this one is 21" is the whole reason the column exists — so it is
 * assigned to the sorted pool and then carried through the search filter
 * unchanged. Renumbering the three rows that match "jordan" as 1, 2, 3 would
 * answer a question nobody asked, and would move the cutoff line every time
 * somebody typed.
 *
 * Search results are ordered by match quality rather than by `order`, because
 * Enter selects the first row and that should be the name being typed, not the
 * highest scorer who happens to contain those letters. Their numbers therefore
 * run out of sequence — which is correct, and is what tells you that #21 is
 * the person you looked up rather than the second-best of the matches.
 */
export function boardRows(
  candidates: readonly Candidate[],
  kinds: readonly InterviewKind[],
  order: BoardOrder,
  query: string
): BoardRow[] {
  const rows = sortBoard(candidates, kinds, order).map((candidate, i) => ({
    candidate,
    position: i + 1,
  }));

  const q = query.trim().toLowerCase();
  if (!q) return rows;

  // `sort` is stable, so within one match rank the rows stay in the order
  // chosen above.
  return rows
    .map((row) => ({ row, r: queryRank(row.candidate, q) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => b.r - a.r)
    .map((x) => x.row);
}

/** The human label for a recommendation key, or an em dash when unrecorded. */
export function recommendationLabel(key: string | null | undefined): string {
  return RECOMMENDATIONS.find((r) => r.key === key)?.label ?? "—";
}

/** 11.5 rather than 11.50, and 14 rather than 14.0. */
export function formatScore(n: number): string {
  return Number(n.toFixed(2)).toString();
}

export type Reviewer = { email: string; name?: string | null };

export type InterviewBoard = {
  /** Which round this board is: its candidates, panels and rubrics are all scoped
   *  to it, and a final-round board is only ever served to exec. */
  round: InterviewRound;
  /** Rounds the viewer may switch to — everyone gets the first, exec also the final. */
  availableRounds: InterviewRound[];
  candidates: Candidate[];
  pool: Reviewer[];
  demo: boolean;
  viewer: string;
  canManage: boolean;
};
