export type PracticeCategory = "tests" | "quiz" | "pyq";

export interface TestQuestion {
  id: string;
  section: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  topperTimeSec: number;
}

export interface SolvedPyqQuestion {
  id: string;
  section: string;
  marks: number;
  question: string;
  answer: string;
  steps: string[];
}

export interface PracticeItem {
  id: string;
  type: PracticeCategory;
  title: string;
  subject: string;
  durationMinutes: number;
  questionsCount: number;
  totalMarks: number;
  positiveMarks: number;
  negativeMarks: number;
  year?: string;
  chapter?: string;
  xpReward?: number;
  badgeLabel: string;
  isHighlighted?: boolean;
  sections: { name: string; count: number }[];
  instructions: string[];
  questions: TestQuestion[];
  solvedPaperQuestions?: SolvedPyqQuestion[];
}

const SCIENCE_MOCK_QUESTIONS: TestQuestion[] = [
  {
    id: "sm-q1",
    section: "Physics",
    question:
      "A particle starts from rest and moves with uniform acceleration of 4 m/s². What distance will it cover in the first 5 seconds?",
    options: ["25 m", "50 m", "100 m", "20 m"],
    correctIndex: 1,
    explanation:
      "Using s = ut + ½at² with u = 0, a = 4 m/s², t = 5 s: s = 0 + ½ × 4 × 25 = 50 m.",
    topperTimeSec: 22,
  },
  {
    id: "sm-q2",
    section: "Physics",
    question:
      "What is the equivalent resistance when two resistors of 4 Ω and 2 Ω are connected in series with a 12 V battery?",
    options: ["1.33 Ω", "2 Ω", "6 Ω", "8 Ω"],
    correctIndex: 2,
    explanation:
      "In series connection, total resistance is direct algebraic sum: R_total = R1 + R2 = 4 + 2 = 6 Ω.",
    topperTimeSec: 16,
  },
  {
    id: "sm-q3",
    section: "Physics",
    question:
      "Which mirror is always used as a rear-view mirror in vehicles due to its wider field of view?",
    options: [
      "Concave mirror",
      "Plane mirror",
      "Convex mirror",
      "Parabolic mirror",
    ],
    correctIndex: 2,
    explanation:
      "Convex mirrors form virtual, erect, and diminished images and cover a wide rear field of view.",
    topperTimeSec: 12,
  },
  {
    id: "sm-q4",
    section: "Chemistry",
    question:
      "Which gas is evolved when dilute hydrochloric acid reacts with zinc granules?",
    options: ["Oxygen", "Hydrogen", "Chlorine", "Nitrogen"],
    correctIndex: 1,
    explanation:
      "Zn + 2HCl ➔ ZnCl2 + H2↑. Active metals displace hydrogen gas from dilute acids.",
    topperTimeSec: 15,
  },
  {
    id: "sm-q5",
    section: "Chemistry",
    question: "What is the pH value of a neutral aqueous solution at 25°C?",
    options: ["0", "5", "7", "14"],
    correctIndex: 2,
    explanation:
      "At 25°C, pure water has equal [H+] and [OH-] concentrations (10⁻⁷ M), giving pH = 7.",
    topperTimeSec: 10,
  },
  {
    id: "sm-q6",
    section: "Chemistry",
    question:
      "Which non-metal is lustrous and conducts electricity in graphite form?",
    options: ["Sulphur", "Carbon", "Phosphorus", "Iodine"],
    correctIndex: 1,
    explanation:
      "Carbon exists as graphite, which has free delocalized electrons enabling electrical conductivity.",
    topperTimeSec: 14,
  },
  {
    id: "sm-q7",
    section: "Biology",
    question:
      "Which organelle is popularly known as the 'suicidal bag' of the cell?",
    options: ["Mitochondria", "Golgi body", "Lysosomes", "Ribosomes"],
    correctIndex: 2,
    explanation:
      "Lysosomes contain hydrolytic digestive enzymes that can digest damaged cellular organelles or the cell itself.",
    topperTimeSec: 11,
  },
  {
    id: "sm-q8",
    section: "Biology",
    question:
      "In human beings, where does the complete digestion of carbohydrates, proteins, and fats occur?",
    options: ["Stomach", "Small intestine", "Large intestine", "Oesophagus"],
    correctIndex: 1,
    explanation:
      "Enzymes from pancreatic juice and intestinal juice complete digestion in the small intestine.",
    topperTimeSec: 14,
  },
];

const MATHS_MOCK_QUESTIONS: TestQuestion[] = [
  {
    id: "mm-q1",
    section: "Algebra",
    question:
      "For what value of k does the quadratic equation x² + 4x + k = 0 have equal real roots?",
    options: ["2", "4", "8", "-4"],
    correctIndex: 1,
    explanation:
      "For equal roots, Discriminant D = b² − 4ac = 0 ➔ 16 − 4(1)(k) = 0 ➔ k = 4.",
    topperTimeSec: 18,
  },
  {
    id: "mm-q2",
    section: "Algebra",
    question: "Find the 10th term of the Arithmetic Progression: 2, 7, 12, ...",
    options: ["42", "45", "47", "52"],
    correctIndex: 2,
    explanation:
      "Using a_n = a + (n − 1)d with a = 2, d = 5, n = 10: a_10 = 2 + 9 × 5 = 47.",
    topperTimeSec: 15,
  },
  {
    id: "mm-q3",
    section: "Trigonometry",
    question: "What is the exact value of (sin² 30° + cos² 30°)?",
    options: ["0", "0.5", "1", "2"],
    correctIndex: 2,
    explanation:
      "By the fundamental trigonometric identity, sin²θ + cos²θ = 1 for any angle θ.",
    topperTimeSec: 9,
  },
  {
    id: "mm-q4",
    section: "Geometry",
    question:
      "The lengths of tangents drawn from an external point to a circle are always:",
    options: ["Perpendicular", "Equal", "Parallel", "Half the radius"],
    correctIndex: 1,
    explanation:
      "Theorem 10.2: Lengths of two tangents drawn from an external point to a circle are equal.",
    topperTimeSec: 12,
  },
];

const MOTION_QUIZ_QUESTIONS: TestQuestion[] = [
  {
    id: "qz-q1",
    section: "Motion",
    question:
      "What does the slope of a Velocity–Time (v–t) graph represent?",
    options: ["Distance covered", "Acceleration", "Speed", "Momentum"],
    correctIndex: 1,
    explanation:
      "Slope = Δv / Δt = Acceleration. The area under a v–t graph gives Displacement.",
    topperTimeSec: 12,
  },
  {
    id: "qz-q2",
    section: "Motion",
    question:
      "If a body moves in a circular path with uniform speed, its motion is:",
    options: [
      "Unaccelerated",
      "Uniform velocity",
      "Accelerated motion",
      "Zero displacement always",
    ],
    correctIndex: 2,
    explanation:
      "Velocity direction changes continuously at every point on the circle, so it is accelerated motion.",
    topperTimeSec: 14,
  },
  {
    id: "qz-q3",
    section: "Motion",
    question: "Which physical quantity is measured in m/s²?",
    options: ["Velocity", "Momentum", "Acceleration", "Impulse"],
    correctIndex: 2,
    explanation:
      "Acceleration is rate of change of velocity per unit time: (m/s) / s = m/s².",
    topperTimeSec: 9,
  },
  {
    id: "qz-q4",
    section: "Motion",
    question:
      "An object travels 16 m in 4 s and then another 16 m in 2 s. What is its average speed?",
    options: ["5.33 m/s", "4.0 m/s", "6.0 m/s", "8.0 m/s"],
    correctIndex: 0,
    explanation:
      "Average speed = Total distance / Total time = (16 + 16) / (4 + 2) = 32 / 6 = 5.33 m/s.",
    topperTimeSec: 20,
  },
  {
    id: "qz-q5",
    section: "Motion",
    question:
      "Which instrument measures the instantaneous speed of a vehicle?",
    options: ["Odometer", "Speedometer", "Barometer", "Anemometer"],
    correctIndex: 1,
    explanation:
      "A speedometer shows instantaneous speed, whereas an odometer records total distance travelled.",
    topperTimeSec: 10,
  },
];

const QUADRATIC_QUIZ_QUESTIONS: TestQuestion[] = [
  {
    id: "qq-q1",
    section: "Quadratics",
    question:
      "If one root of 2x² + kx − 6 = 0 is 2, find the value of k.",
    options: ["-1", "1", "-2", "2"],
    correctIndex: 0,
    explanation:
      "Substitute x = 2: 2(4) + 2k − 6 = 0 ➔ 2 + 2k = 0 ➔ k = −1.",
    topperTimeSec: 18,
  },
  {
    id: "qq-q2",
    section: "Quadratics",
    question: "The roots of x² − 5x + 6 = 0 are:",
    options: ["2 and 3", "-2 and -3", "1 and 6", "-1 and 6"],
    correctIndex: 0,
    explanation: "Factorizing gives (x − 2)(x − 3) = 0, so x = 2 or x = 3.",
    topperTimeSec: 12,
  },
  {
    id: "qq-q3",
    section: "Quadratics",
    question: "Sum of the roots of ax² + bx + c = 0 is equal to:",
    options: ["b/a", "-b/a", "c/a", "-c/a"],
    correctIndex: 1,
    explanation:
      "By Vieta's formula, α + β = −b/a and product of roots αβ = c/a.",
    topperTimeSec: 10,
  },
];

const PYQ_SCIENCE_QUESTIONS: TestQuestion[] = [
  {
    id: "pyq-q1",
    section: "Sec A (1M MCQ)",
    question: "Which phenomenon always results in a cooling effect?",
    options: ["Condensation", "Evaporation", "Sublimation", "Deposition"],
    correctIndex: 1,
    explanation:
      "During evaporation, surface particles absorb latent heat of vaporization from the surroundings, causing cooling.",
    topperTimeSec: 11,
  },
  {
    id: "pyq-q2",
    section: "Sec A (1M MCQ)",
    question: "Which of the following is NOT a homogeneous mixture?",
    options: ["Air", "Sugar in water", "Milk in water", "Brass alloy"],
    correctIndex: 2,
    explanation:
      "Milk in water is a colloidal solution (heterogeneous mixture showing the Tyndall effect).",
    topperTimeSec: 14,
  },
  {
    id: "pyq-q3",
    section: "Sec A (1M MCQ)",
    question:
      "Which gas turns lime water milky when passed through it in moderate amounts?",
    options: ["SO2", "CO2", "NO2", "O2"],
    correctIndex: 1,
    explanation:
      "Ca(OH)2 + CO2 ➔ CaCO3↓ (white precipitate making lime water milky) + H2O.",
    topperTimeSec: 12,
  },
  {
    id: "pyq-q4",
    section: "Sec A (1M MCQ)",
    question: "The SI unit of electric power is:",
    options: ["Joule", "Watt", "Volt", "Coulomb"],
    correctIndex: 1,
    explanation:
      "Power P = Work/Time = Joule/sec = Watt (W).",
    topperTimeSec: 9,
  },
];

const PYQ_SCIENCE_SOLVED: SolvedPyqQuestion[] = [
  {
    id: "sol-1",
    section: "Sec A: 1M MCQ",
    marks: 1,
    question: "Which phenomenon always results in a cooling effect?",
    answer: "(b) Evaporation",
    steps: [
      "Surface molecules absorb latent heat of vaporization from surroundings.",
      "This heat loss lowers the temperature of the surface, producing cooling.",
    ],
  },
  {
    id: "sol-2",
    section: "Sec A: 1M MCQ",
    marks: 1,
    question: "Which of the following is NOT a homogeneous mixture?",
    answer: "(c) Milk in water",
    steps: [
      "Milk is a colloid (fat and protein globules suspended in water).",
      "Unlike sugar solution or alloys, colloids are heterogeneous at the microscopic level.",
    ],
  },
  {
    id: "sol-3",
    section: "Sec B: 2M",
    marks: 2,
    question:
      "A bus decreases its speed from 80 km/h to 60 km/h in 5 seconds. Find the acceleration of the bus.",
    answer: "a = −1.11 m/s²",
    steps: [
      "Initial velocity u = 80 × (5/18) = 22.22 m/s",
      "Final velocity v = 60 × (5/18) = 16.67 m/s",
      "Acceleration a = (v − u) / t = (16.67 − 22.22) / 5 = −1.11 m/s²",
    ],
  },
  {
    id: "sol-4",
    section: "Sec C: 3M",
    marks: 3,
    question:
      "State Ohm's Law. Draw a labelled circuit diagram and calculate current for V = 12 V, R = 6 Ω.",
    answer: "Current I = 2 A",
    steps: [
      "Statement: At constant temperature, V ∝ I, i.e. V = I × R.",
      "Circuit includes cell, ammeter in series, voltmeter in parallel across R, and key.",
      "I = V / R = 12 / 6 = 2 Ampere.",
    ],
  },
];

export const MOCK_TESTS_DATA: PracticeItem[] = [
  {
    id: "mock-sci-04",
    type: "tests",
    title: "Class 10th Science Full Syllabus Mock Test #04",
    subject: "Science",
    durationMinutes: 45,
    questionsCount: SCIENCE_MOCK_QUESTIONS.length,
    totalMarks: SCIENCE_MOCK_QUESTIONS.length * 4,
    positiveMarks: 4,
    negativeMarks: 1,
    badgeLabel: "AVAILABLE NOW",
    sections: [
      { name: "Physics", count: 3 },
      { name: "Chemistry", count: 3 },
      { name: "Biology", count: 2 },
    ],
    instructions: [
      "Timer starts immediately after tapping Start Test Now.",
      "Correct answer awards +4 marks; incorrect answer deducts −1 mark.",
      "Unattempted questions carry 0 marks. Use Palette (▦) to jump anytime.",
    ],
    questions: SCIENCE_MOCK_QUESTIONS,
  },
  {
    id: "mock-math-03",
    type: "tests",
    title: "Mid-Term Mathematics Practice Series #03",
    subject: "Maths",
    durationMinutes: 30,
    questionsCount: MATHS_MOCK_QUESTIONS.length,
    totalMarks: MATHS_MOCK_QUESTIONS.length * 4,
    positiveMarks: 4,
    negativeMarks: 1,
    badgeLabel: "BOARD SERIES",
    sections: [
      { name: "Algebra", count: 2 },
      { name: "Trigonometry", count: 1 },
      { name: "Geometry", count: 1 },
    ],
    instructions: [
      "Complete all Algebra, Trigonometry and Geometry questions within 30 minutes.",
      "Marking scheme: +4 for correct answer, −1 for wrong answer.",
      "You can mark tricky numericals for review and return using the Palette.",
    ],
    questions: MATHS_MOCK_QUESTIONS,
  },
  {
    id: "mock-sst-02",
    type: "tests",
    title: "Social Science & Rapid NCERT Mock #02",
    subject: "SST",
    durationMinutes: 25,
    questionsCount: PYQ_SCIENCE_QUESTIONS.length,
    totalMarks: PYQ_SCIENCE_QUESTIONS.length * 4,
    positiveMarks: 4,
    negativeMarks: 1,
    badgeLabel: "NEW SERIES",
    sections: [{ name: "Sec A (1M MCQ)", count: 4 }],
    instructions: [
      "Timed NCERT objective series with negative marking (+4 / −1).",
      "Review detailed explanations after submitting your attempt.",
    ],
    questions: PYQ_SCIENCE_QUESTIONS,
  },
];

export const DAILY_QUIZZES_DATA: PracticeItem[] = [
  {
    id: "quiz-motion-01",
    type: "quiz",
    title: "Motion Graphs & Equations Quick Quiz",
    subject: "Science",
    durationMinutes: 10,
    questionsCount: MOTION_QUIZ_QUESTIONS.length,
    totalMarks: MOTION_QUIZ_QUESTIONS.length,
    positiveMarks: 1,
    negativeMarks: 0,
    xpReward: 50,
    badgeLabel: "TODAY'S QUIZ",
    isHighlighted: true,
    sections: [{ name: "Motion", count: MOTION_QUIZ_QUESTIONS.length }],
    instructions: [
      "Tap any option to immediately see whether it is right or wrong.",
      "No negative marking (+1 mark per correct MCQ, +50 XP reward).",
    ],
    questions: MOTION_QUIZ_QUESTIONS,
  },
  {
    id: "quiz-quad-02",
    type: "quiz",
    title: "Mathematics: Quadratic Equations Boost",
    subject: "Maths",
    durationMinutes: 8,
    questionsCount: QUADRATIC_QUIZ_QUESTIONS.length,
    totalMarks: QUADRATIC_QUIZ_QUESTIONS.length,
    positiveMarks: 1,
    negativeMarks: 0,
    xpReward: 40,
    badgeLabel: "CHAPTER BOOST",
    sections: [{ name: "Quadratics", count: QUADRATIC_QUIZ_QUESTIONS.length }],
    instructions: [
      "Direct 1-tap instant answer check with formula recap.",
      "Finish all questions to save your streak & review mistakes.",
    ],
    questions: QUADRATIC_QUIZ_QUESTIONS,
  },
];

export const PYQ_PAPERS_DATA: PracticeItem[] = [
  {
    id: "pyq-cbse-2024-sci",
    type: "pyq",
    title: "CBSE Class 10 Annual Original Exam Paper 2024",
    subject: "Science",
    year: "2024",
    chapter: "Full Paper",
    durationMinutes: 30,
    questionsCount: PYQ_SCIENCE_QUESTIONS.length,
    totalMarks: PYQ_SCIENCE_QUESTIONS.length,
    positiveMarks: 1,
    negativeMarks: 0,
    badgeLabel: "CBSE 2024 • SET 1",
    sections: [{ name: "Sec A (1M MCQ)", count: PYQ_SCIENCE_QUESTIONS.length }],
    instructions: [
      "Attempt Official CBSE Board Section A MCQs under timed conditions.",
      "Board Pattern Marking: +1 Mark per correct answer, 0 negative marking.",
      "After submitting, you can also open the full Solved Reader (Sec A–C).",
    ],
    questions: PYQ_SCIENCE_QUESTIONS,
    solvedPaperQuestions: PYQ_SCIENCE_SOLVED,
  },
  {
    id: "pyq-cbse-2025-math",
    type: "pyq",
    title: "CBSE Standard Maths Board Paper 2025",
    subject: "Maths",
    year: "2025",
    chapter: "Algebra & Trig",
    durationMinutes: 30,
    questionsCount: MATHS_MOCK_QUESTIONS.length,
    totalMarks: MATHS_MOCK_QUESTIONS.length,
    positiveMarks: 1,
    negativeMarks: 0,
    badgeLabel: "CBSE 2025 • SOLVED",
    sections: [
      { name: "Algebra", count: 2 },
      { name: "Trigonometry", count: 1 },
      { name: "Geometry", count: 1 },
    ],
    instructions: [
      "Standard Maths Board MCQs (+1 / 0, zero negative marking).",
      "Compare your accuracy and view step-by-step solutions after submit.",
    ],
    questions: MATHS_MOCK_QUESTIONS,
    solvedPaperQuestions: [
      {
        id: "msol-1",
        section: "Sec A: 1M MCQ",
        marks: 1,
        question:
          "For what value of k does x² + 4x + k = 0 have equal real roots?",
        answer: "(b) k = 4",
        steps: [
          "For equal roots, Discriminant D = b² − 4ac = 0.",
          "4² − 4(1)(k) = 0 ➔ 16 = 4k ➔ k = 4.",
        ],
      },
      {
        id: "msol-2",
        section: "Sec B: 2M",
        marks: 2,
        question: "Find the 10th term of the AP: 2, 7, 12, ...",
        answer: "a₁₀ = 47",
        steps: [
          "First term a = 2, common difference d = 7 − 2 = 5.",
          "a₁₀ = a + 9d = 2 + 9(5) = 47.",
        ],
      },
    ],
  },
  {
    id: "pyq-cbse-2023-sci",
    type: "pyq",
    title: "CBSE Class 10 Science Board Paper 2023",
    subject: "Science",
    year: "2023",
    chapter: "Electricity & Light",
    durationMinutes: 25,
    questionsCount: PYQ_SCIENCE_QUESTIONS.length,
    totalMarks: PYQ_SCIENCE_QUESTIONS.length,
    positiveMarks: 1,
    negativeMarks: 0,
    badgeLabel: "CBSE 2023 • SET 2",
    sections: [{ name: "Sec A (1M MCQ)", count: PYQ_SCIENCE_QUESTIONS.length }],
    instructions: [
      "CBSE 2023 objective practice (+1 / 0 marking).",
      "Switch anytime between Solved Paper reading mode and CBT attempt.",
    ],
    questions: PYQ_SCIENCE_QUESTIONS,
    solvedPaperQuestions: PYQ_SCIENCE_SOLVED,
  },
];

export const ALL_PRACTICE_ITEMS: PracticeItem[] = [
  ...MOCK_TESTS_DATA,
  ...DAILY_QUIZZES_DATA,
  ...PYQ_PAPERS_DATA,
];

export function getPracticeItemById(id?: string): PracticeItem | undefined {
  if (!id) return undefined;
  return ALL_PRACTICE_ITEMS.find((item) => item.id === id);
}
