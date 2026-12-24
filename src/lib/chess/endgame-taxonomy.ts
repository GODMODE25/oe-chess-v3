import type { EndgameFamily } from "./types";

export type EndgameSubcategory = {
  id: string;
  name: string;
  description: string;
  target: "checkmate" | "win" | "draw" | "promote" | "hold" | "best-line";
};

export type EndgameFamilyDefinition = {
  id: EndgameFamily;
  name: string;
  description: string;
  subcategories: EndgameSubcategory[];
};

const sub = (id: string, name: string, description: string, target: EndgameSubcategory["target"] = "best-line"): EndgameSubcategory => ({ id, name, description, target });

export const ENDGAME_FAMILIES: EndgameFamilyDefinition[] = [
  {
    id: "basic",
    name: "Basic mates",
    description: "The essential technical finishes: force the king to the edge, coordinate your pieces, and mate cleanly.",
    subcategories: [
      sub("queen-vs-king", "Queen versus king", "Box the king in, centralize your king, and deliver the final mate.", "checkmate"),
      sub("rook-vs-king", "Rook versus king", "Cut off the king with the rook, bring your king up, and finish on the edge.", "checkmate"),
      sub("ladder-mate", "Two-rook ladder mate", "Coordinate two rooks to drive the king across the board and deliver a clean ladder mate.", "checkmate"),
      sub("two-bishop-mate", "Two-bishop mate", "Use the bishops together to drive the king into the corner.", "checkmate"),
      sub("bishop-and-knight-mate", "Bishop-and-knight mate", "Master the triangle method, wrong-corner correction, and W manoeuvre.", "checkmate"),
      sub("queen-vs-piece", "Queen versus a minor piece", "Convert queen versus bishop or knight without stalemate tricks.", "checkmate"),
    ],
  },
  {
    id: "pawn",
    name: "Pawn endings",
    description: "King geometry, tempi, races, and the pawn structures that decide the result.",
    subcategories: [
      sub("opposition", "Opposition", "Direct, distant, and diagonal opposition with the king and pawn.", "win"),
      sub("key-squares", "Key and corresponding squares", "Reach the right squares before pushing the pawn.", "win"),
      sub("triangulation", "Triangulation and reserve tempi", "Lose a tempo to gain the opposition at the decisive moment.", "win"),
      sub("breakthroughs", "Breakthroughs and outside passers", "Calculate pawn breaks and create a second weakness.", "win"),
      sub("promotion-races", "Promotion races", "Compare promotion tempi, checks, and underpromotions.", "promote"),
      sub("rook-pawn-exceptions", "Rook-pawn exceptions", "Know when the rook pawn is drawn despite extra king support.", "draw"),
      sub("queen-vs-pawn", "Queen versus pawn", "Stop the pawn with checks, blockade, or the right king route.", "win"),
    ],
  },
  {
    id: "bishop",
    name: "Bishop endings",
    description: "Same-colored and opposite-colored bishops, fortresses, and bishop-versus-knight decisions.",
    subcategories: [
      sub("same-colored-bishops", "Same-colored bishops", "Improve the bishop, fix weaknesses, and convert the extra pawn.", "win"),
      sub("opposite-colored-bishops", "Opposite-colored bishops", "Attack the right color complex and recognize fortress positions.", "draw"),
      sub("bishop-vs-knight", "Bishop versus knight", "Exploit the bishop's range or the knight's blockading squares.", "best-line"),
      sub("wrong-bishop", "Wrong bishop and fortress", "Recognize drawn pawn endings and find the only defensive setup.", "draw"),
      sub("two-bishops-vs-bishop", "Two bishops versus bishop", "Coordinate the bishops without allowing perpetual blockade.", "win"),
    ],
  },
  {
    id: "knight",
    name: "Knight endings",
    description: "Knight blockades, domination, races, and the difficult two-knights technique.",
    subcategories: [
      sub("knight-vs-knight", "Knight versus knight", "Use zugzwang, outposts, and king activity to win the pawn ending.", "best-line"),
      sub("two-knights-vs-pawn", "Two knights versus pawn", "Study the Troitzky line and the fifty-move-rule complications.", "win"),
      sub("knight-vs-pawns", "Knight versus pawns", "Blockade connected passers and calculate the race precisely.", "draw"),
      sub("knight-races", "Knight and pawn races", "Compare promotion routes and tactical forks.", "promote"),
    ],
  },
  {
    id: "minor",
    name: "Minor-piece endings",
    description: "Bishop-and-knight matchups, minor-piece races, and mixed minor-piece material.",
    subcategories: [
      sub("bishop-and-knight-mate", "Bishop-and-knight mate", "Drive the king to the correct corner and coordinate the final net.", "checkmate"),
      sub("bishop-vs-knight", "Bishop versus knight", "Use the bishop's reach or the knight's blockade to control the ending.", "best-line"),
      sub("minor-piece-races", "Minor-piece and pawn races", "Compare piece activity, passed pawns, and promotion tempi.", "promote"),
    ],
  },
  {
    id: "rook",
    name: "Rook endings",
    description: "Lucena, Philidor, active-rook defense, checking distance, and practical rook technique.",
    subcategories: [
      sub("lucena", "Lucena", "Build the bridge and shield the king from checks.", "win"),
      sub("philidor", "Philidor and advanced Philidor", "Hold from the third rank or prevent the defender from reaching it.", "draw"),
      sub("vancura", "Vancura defense", "Use side checks and the rook-pawn geometry to hold the draw.", "draw"),
      sub("rook-pawn-ending", "Rook pawn endings", "Handle rook pawns, stalemate resources, and king cutoffs.", "draw"),
      sub("rook-vs-multiple-pawns", "Rook versus multiple pawns", "Calculate connected passers, checks, and sacrifice resources.", "best-line"),
      sub("saavedra", "Saavedra and rook sacrifices", "Promote with the underpromotion and rook sacrifice motifs.", "promote"),
      sub("practical-rook", "Practical rook play", "Choose active rook squares and convert messy positions.", "best-line"),
    ],
  },
  {
    id: "queen",
    name: "Queen endings",
    description: "Checks, promotion races, queen-versus-piece conversions, and perpetual-check defenses.",
    subcategories: [
      sub("queen-vs-bishop", "Queen versus bishop", "Coordinate the queen and king while avoiding stalemate.", "checkmate"),
      sub("queen-vs-knight", "Queen versus knight", "Prevent fortress resources and force the knight away.", "checkmate"),
      sub("queen-vs-rook", "Queen versus rook", "Activate the king, break the defensive ranks, and fork the rook.", "win"),
      sub("queen-vs-pawn", "Queen versus pawn", "Stop dangerous pawns and calculate checking distances.", "win"),
      sub("queen-and-pawn-vs-queen", "Queen and pawn versus queen", "Use checks, shelter, and promotion threats without allowing perpetual.", "win"),
    ],
  },
  {
    id: "rook-minor",
    name: "Rook and minor piece",
    description: "The technically difficult mixed endings where tablebase knowledge and defensive technique matter most.",
    subcategories: [
      sub("rook-vs-bishop", "Rook versus bishop", "Convert the extra exchange while respecting fortress resources.", "win"),
      sub("rook-vs-knight", "Rook versus knight", "Use king activity and restrict the knight's defensive squares.", "win"),
      sub("rook-bishop-vs-rook", "Rook and bishop versus rook", "Study Cochrane, Szen, second-rank, Philidor, and Lolli positions.", "draw"),
      sub("rook-knight-vs-rook", "Rook and knight versus rook", "Find practical checks and avoid perpetual defensive setups.", "best-line"),
    ],
  },
  {
    id: "practical",
    name: "Practical and strategic",
    description: "Decision-making positions: fortresses, zugzwang, exchanges, activity, and defensive resources.",
    subcategories: [
      sub("fortresses", "Fortresses and blockade", "Recognize when to stop trying to win and build the fortress.", "draw"),
      sub("zugzwang", "Zugzwang", "Use waiting moves and reserve tempi to force a concession.", "best-line"),
      sub("conversion-decisions", "Conversion decisions", "Choose the right exchange, pawn break, or king route.", "best-line"),
      sub("defensive-resources", "Practical defense", "Find the one active resource that keeps a difficult ending alive.", "draw"),
    ],
  },
];

export const ENDGAME_FAMILY_MAP = Object.fromEntries(ENDGAME_FAMILIES.map((family) => [family.id, family])) as Record<EndgameFamily, EndgameFamilyDefinition>;
export const ENDGAME_SUBCATEGORY_MAP = Object.fromEntries(ENDGAME_FAMILIES.flatMap((family) => family.subcategories.map((item) => [item.id, item]))) as Record<string, EndgameSubcategory>;
