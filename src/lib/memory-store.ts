export interface UserRow {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  authProvider: string;
  role: 'student' | 'teacher' | 'admin';
  learningLevel: string;
  dailyGoalMinutes: number;
  streakDays: number;
  totalHours: number;
  bio: string;
  avatarUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubjectRow {
  id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  imageUrl: string;
  accentHex: string;
  createdAt: Date;
}

export interface TopicRow {
  id: number;
  subjectId: number;
  title: string;
  description: string;
  orderIndex: number;
  difficulty: string;
  estimatedMinutes: number;
  content: string;
}

export interface CourseRow {
  id: number;
  subjectId: number;
  title: string;
  description: string;
  level: string;
  durationHours: number;
  modulesCount: number;
}

export interface AssessmentRow {
  id: number;
  title: string;
  description: string;
  subjectId: number;
  topicId: number | null;
  difficulty: string;
  durationMinutes: number;
  totalQuestions: number;
  createdByUserId: number | null;
  isAiGenerated: boolean;
  createdAt: Date;
}

export interface QuestionRow {
  id: number;
  assessmentId: number;
  topicId: number | null;
  questionText: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: string;
  orderIndex: number;
}

export interface AttemptRow {
  id: number;
  assessmentId: number;
  userId: number;
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  difficultyAchieved: string;
  durationSec: number;
  weakTopics: string[];
  completedAt: Date;
}

export interface AnswerRow {
  id: number;
  assessmentId: number;
  attemptId: number;
  userId: number;
  questionId: number;
  selectedIndex: number;
  isCorrect: boolean;
  timeSpentSec: number;
}

export interface ProgressRow {
  id: number;
  userId: number;
  subjectId: number;
  topicId: number;
  status: 'not_started' | 'in_progress' | 'completed';
  masteryScore: number;
  timeSpentMinutes: number;
  lastAccessedAt: Date;
}

export interface RecommendationRow {
  id: number;
  userId: number;
  subjectId: number | null;
  topicId: number | null;
  title: string;
  rationale: string;
  recommendedLevel: string;
  priority: string;
  actionType: string;
  status: 'active' | 'completed' | 'dismissed';
  createdAt: Date;
}

export interface StudyMaterialRow {
  id: number;
  userId: number | null;
  subjectId: number | null;
  title: string;
  fileName: string;
  mimeType: string;
  extractedText: string;
  summary: string;
  wordCount: number;
  isShared: boolean;
  createdAt: Date;
}

export interface TutorMessageRow {
  id: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  topicContext: string;
  createdAt: Date;
}

export interface TeacherClassRow {
  id: number;
  name: string;
  subjectId: number;
  teacherUserId: number;
  joinCode: string;
  description: string;
  createdAt: Date;
}

export interface ContactInquiryRow {
  id: number;
  name: string;
  email: string;
  message: string;
  createdAt: Date;
}

export interface MemoryStore {
  users: UserRow[];
  subjects: SubjectRow[];
  topics: TopicRow[];
  courses: CourseRow[];
  assessments: AssessmentRow[];
  questions: QuestionRow[];
  attempts: AttemptRow[];
  answers: AnswerRow[];
  progress: ProgressRow[];
  recommendations: RecommendationRow[];
  materials: StudyMaterialRow[];
  tutorMessages: TutorMessageRow[];
  classes: TeacherClassRow[];
  inquiries: ContactInquiryRow[];
  seq: Record<string, number>;
}

declare global {
  var _starkMemoryStore: MemoryStore | undefined;
}

export function nextId(store: MemoryStore, key: string): number {
  const current = store.seq[key] ?? 1;
  store.seq[key] = current + 1;
  return current;
}

function createSeededStore(): MemoryStore {
  const now = new Date();
  const store: MemoryStore = {
    users: [
      {
        id: 1,
        uid: 'workspace_default',
        email: (process.env['ADMIN_EMAIL'] ?? 'naseerhusain1068@gmail.com').trim().toLowerCase(),
        displayName: 'Naseer Husain',
        authProvider: 'open',
        role: 'admin',
        learningLevel: 'Intermediate',
        dailyGoalMinutes: 60,
        streakDays: 1,
        totalHours: 0,
        bio: '',
        avatarUrl: '',
        createdAt: now,
        updatedAt: now,
      },
    ],
    subjects: [],
    topics: [],
    courses: [],
    assessments: [],
    questions: [],
    attempts: [],
    answers: [],
    progress: [],
    recommendations: [],
    materials: [],
    tutorMessages: [],
    classes: [],
    inquiries: [],
    seq: {
      users: 2,
      subjects: 1,
      topics: 1,
      courses: 1,
      assessments: 1,
      questions: 1,
      attempts: 1,
      answers: 1,
      progress: 1,
      recommendations: 1,
      materials: 1,
      tutorMessages: 1,
      classes: 1,
      inquiries: 1,
    },
  };

  const subjectDefs = [
    {
      slug: 'programming',
      name: 'Programming',
      category: 'Core Engineering',
      difficulty: 'Beginner',
      description: 'Master Python fundamentals, data structures, clean architecture, and algorithmic problem solving.',
      imageUrl: '',
      accentHex: '#00E5FF',
      topics: [
        {
          title: 'Python Fundamentals',
          description: 'Variables, control flow, functions, collections, and idiomatic comprehensions.',
          difficulty: 'Beginner',
          estimatedMinutes: 35,
          content:
            'Python emphasizes clarity and expressive data handling. Core primitives include int, float, bool, and str, while structural collections (list, tuple, dict, set) anchor everyday engineering. Prefer list and dict comprehensions for concise transformations, write pure functions with type hints, and manage resources with context managers (with open(...) as f).',
        },
        {
          title: 'Data Structures & Algorithms',
          description: 'Complexity analysis, hash maps, trees, graphs, sorting, and dynamic programming.',
          difficulty: 'Intermediate',
          estimatedMinutes: 50,
          content:
            'Algorithmic efficiency is measured with Big-O notation describing growth of time and memory relative to input size n. Hash maps deliver O(1) average lookup; balanced binary search trees guarantee O(log n) ordered access; Dijkstra and BFS/DFS govern graph traversal. Break overlapping subproblems into memoized states for dynamic programming.',
        },
        {
          title: 'Object-Oriented & Async Design',
          description: 'SOLID principles, dataclasses, concurrency with async/await, and modular packaging.',
          difficulty: 'Advanced',
          estimatedMinutes: 45,
          content:
            'Scalable software separates state from behavior through clear contracts. Favor composition over deep inheritance hierarchies, use immutable dataclasses for domain messages, and apply asynchronous I/O event loops when coordinating concurrent network calls without blocking threads.',
        },
      ],
      course: {
        title: 'Python Engineering Track',
        description: 'From syntax fluency to production-grade asynchronous systems and algorithmic rigor.',
        level: 'Beginner',
        durationHours: 14,
        modulesCount: 8,
      },
      assessment: {
        title: 'Python & Algorithms Diagnostic',
        description: 'Adaptive check covering Python primitives, complexity, and design patterns.',
        difficulty: 'Intermediate',
        durationMinutes: 12,
        questions: [
          {
            questionText: 'What is the average-case time complexity of looking up a key in a Python dictionary?',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            correctIndex: 0,
            explanation: 'Python dictionaries are implemented as hash tables, giving constant O(1) average-time lookup.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'Which data structure follows the Last-In, First-Out (LIFO) principle?',
            options: ['Queue', 'Stack', 'Min-Heap', 'Linked Hash Map'],
            correctIndex: 1,
            explanation: 'A stack pushes and pops items from the same top end, producing LIFO ordering.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'Why does using a mutable list as a default function argument cause subtle bugs in Python?',
            options: [
              'Default arguments are evaluated once at function definition time',
              'Lists cannot be modified inside functions',
              'Python raises a TypeError at runtime',
              'Default lists are converted into tuples silently',
            ],
            correctIndex: 0,
            explanation: 'Python binds default values once when the def statement executes, so all calls share the same list object.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Which algorithm finds the shortest path in a weighted graph with non-negative edge weights?',
            options: ['Depth-First Search', 'Dijkstra Algorithm', 'Bubble Sort', 'Kruskal Algorithm'],
            correctIndex: 1,
            explanation: 'Dijkstra greedily settles the closest unvisited node using a priority queue when all edge weights are non-negative.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'What advantage does Python asyncio provide for I/O-bound workloads?',
            options: [
              'It bypasses CPU limits for heavy matrix multiplication',
              'It overlaps waiting periods across many coroutines on a single event loop',
              'It compiles Python functions directly to machine code',
              'It eliminates the need for network error handling',
            ],
            correctIndex: 1,
            explanation: 'Async coroutines yield control while awaiting I/O so other tasks can progress concurrently without thread overhead.',
            difficulty: 'Advanced',
          },
        ],
      },
    },
    {
      slug: 'artificial-intelligence',
      name: 'Artificial Intelligence',
      category: 'Intelligent Systems',
      difficulty: 'Intermediate',
      description: 'Search, knowledge representation, reasoning agents, transformers, and multimodal architectures.',
      imageUrl: '/src/assets/images/hub_ai_ml_module_1797962450783.jpg',
      accentHex: '#00E5FF',
      topics: [
        {
          title: 'Heuristic Search & Planning',
          description: 'State-space search, A* admissibility, minimax, and alpha-beta pruning.',
          difficulty: 'Beginner',
          estimatedMinutes: 40,
          content:
            'Intelligent agents navigate state spaces using evaluation functions f(n) = g(n) + h(n). A* guarantees optimal paths when heuristic h(n) is admissible (never overestimates remaining cost). In adversarial games, minimax paired with alpha-beta pruning eliminates branches that cannot influence the final decision.',
        },
        {
          title: 'Transformer & Attention Mechanisms',
          description: 'Self-attention, positional encoding, multi-head projections, and scaling laws.',
          difficulty: 'Intermediate',
          estimatedMinutes: 55,
          content:
            'Scaled dot-product attention computes Softmax(QK^T / sqrt(d_k)) V, enabling every token to attend directly to relevant context regardless of distance. Multi-head attention captures complementary semantic, syntactic, and positional subspaces in parallel.',
        },
        {
          title: 'Agentic Systems & Evaluation',
          description: 'Tool calling, retrieval grounding, hallucination mitigation, and benchmark design.',
          difficulty: 'Advanced',
          estimatedMinutes: 45,
          content:
            'Modern AI systems pair language models with deterministic tools, external memory, and grounding citations. Robust deployment requires systematic evaluation across accuracy, calibration, latency, and safety guardrails.',
        },
      ],
      course: {
        title: 'Foundations of Modern AI',
        description: 'Bridge classical planning algorithms with contemporary transformer and agentic reasoning.',
        level: 'Intermediate',
        durationHours: 16,
        modulesCount: 7,
      },
      assessment: {
        title: 'Artificial Intelligence Core Exam',
        description: 'Evaluate mastery across search heuristics, attention math, and agent design.',
        difficulty: 'Intermediate',
        durationMinutes: 15,
        questions: [
          {
            questionText: 'For A* search to guarantee an optimal path, what property must its heuristic h(n) satisfy?',
            options: [
              'Admissibility — never overestimate the true cost to the goal',
              'Always return zero for non-goal nodes',
              'Strictly overestimate distance to prune faster',
              'Depend only on depth in the tree',
            ],
            correctIndex: 0,
            explanation: 'An admissible heuristic guarantees A* never skips a cheaper actual path to the goal.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'Why do transformers divide the dot product QK^T by sqrt(d_k) before applying softmax?',
            options: [
              'To reduce memory allocation of the query tensor',
              'To prevent large dot products from pushing softmax into tiny-gradient saturation regions',
              'To convert attention scores into integer indices',
              'To enforce causal masking automatically',
            ],
            correctIndex: 1,
            explanation: 'Scaling by sqrt(d_k) keeps dot-product variance near 1 so gradients remain stable during backpropagation.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'What is the primary purpose of positional encodings in transformer architectures?',
            options: [
              'To compress embeddings down to 8-bit values',
              'To inject token order information since self-attention is permutation-invariant',
              'To replace layer normalization',
              'To store API keys securely',
            ],
            correctIndex: 1,
            explanation: 'Without positional encodings, self-attention treats a sequence as an unordered bag of tokens.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Which technique reduces unsupported claims by supplying verified source excerpts at inference time?',
            options: ['Dropout', 'Retrieval-Augmented Generation (RAG)', 'Weight Decay', 'Batch Shuffling'],
            correctIndex: 1,
            explanation: 'RAG grounds generation in retrieved documents, dramatically lowering hallucination rates on domain queries.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'In minimax with alpha-beta pruning, what happens when beta <= alpha at a node?',
            options: [
              'Remaining sibling branches are pruned because they cannot affect the optimal move',
              'The search restarts from the root',
              'The evaluation function is inverted',
              'Depth limit is doubled automatically',
            ],
            correctIndex: 0,
            explanation: 'When beta <= alpha, an opponent already has a better guaranteed outcome elsewhere in the tree.',
            difficulty: 'Advanced',
          },
        ],
      },
    },
    {
      slug: 'machine-learning',
      name: 'Machine Learning',
      category: 'Intelligent Systems',
      difficulty: 'Intermediate',
      description: 'Supervised modeling, regularization, gradient optimization, evaluation metrics, and neural training.',
      imageUrl: '',
      accentHex: '#007BFF',
      topics: [
        {
          title: 'Regression & Regularization',
          description: 'Linear models, bias-variance tradeoff, L1/L2 penalties, and cross-validation.',
          difficulty: 'Beginner',
          estimatedMinutes: 40,
          content:
            'Generalization balances bias (underfitting) against variance (overfitting). Ridge (L2) shrinks correlated weights smoothly toward zero, while Lasso (L1) induces sparsity for feature selection. Always evaluate models using k-fold cross-validation on held-out folds.',
        },
        {
          title: 'Gradient Descent & Optimization',
          description: 'Loss landscapes, learning rates, momentum, Adam, and vanishing gradients.',
          difficulty: 'Intermediate',
          estimatedMinutes: 45,
          content:
            'Optimization updates parameters theta <- theta - eta * grad L. Adaptive optimizers like Adam maintain exponential moving averages of first and second gradient moments to navigate steep ravines and flat plateaus smoothly.',
        },
        {
          title: 'Ensemble Learning & Diagnostics',
          description: 'Bagging, Random Forests, Gradient Boosting, ROC-AUC, and precision-recall calibration.',
          difficulty: 'Advanced',
          estimatedMinutes: 50,
          content:
            'Bagging reduces variance by averaging independent high-variance trees (Random Forest). Boosting sequentially fits residual errors to slash bias (XGBoost, LightGBM). For imbalanced datasets, prefer Precision-Recall AUC and F1 over raw accuracy.',
        },
      ],
      course: {
        title: 'Applied Machine Learning Lab',
        description: 'Build, diagnose, and calibrate predictive models with mathematical precision.',
        level: 'Intermediate',
        durationHours: 18,
        modulesCount: 9,
      },
      assessment: {
        title: 'ML Modeling & Metrics Check',
        description: 'Diagnostic covering overfitting, loss optimization, and classification metrics.',
        difficulty: 'Intermediate',
        durationMinutes: 14,
        questions: [
          {
            questionText: 'A model achieves 99% training accuracy but only 61% validation accuracy. Which condition is most likely?',
            options: ['Underfitting (high bias)', 'Overfitting (high variance)', 'Perfect calibration', 'Vanishing learning rate'],
            correctIndex: 1,
            explanation: 'A large gap between high training accuracy and poor validation accuracy indicates overfitting.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'How does L1 (Lasso) regularization differ from L2 (Ridge) regularization?',
            options: [
              'L1 can drive irrelevant feature weights exactly to zero',
              'L2 removes features completely while L1 never changes them',
              'L1 only works for image classification',
              'L2 increases model complexity',
            ],
            correctIndex: 0,
            explanation: 'The sharp corners of the L1 penalty constraint promote sparse weight vectors where weak coefficients become exactly zero.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'When evaluating a rare-disease detector with 1% positive cases, which metric is most informative?',
            options: ['Raw accuracy', 'Precision-Recall / F1 score', 'Number of training epochs', 'Batch size'],
            correctIndex: 1,
            explanation: 'Predicting negative for every patient yields 99% accuracy yet misses every positive case; Precision-Recall reflects true utility.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Which ensemble technique trains weak trees sequentially to correct prior residual errors?',
            options: ['Bagging', 'Gradient Boosting', 'K-Means', 'PCA'],
            correctIndex: 1,
            explanation: 'Gradient boosting iteratively fits new trees against the negative gradient of the loss function.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'What is the main risk of choosing a learning rate that is excessively high in gradient descent?',
            options: [
              'Convergence becomes too slow to measure',
              'Updates overshoot the minimum and loss can oscillate or diverge',
              'The dataset automatically shrinks',
              'Regularization turns off',
            ],
            correctIndex: 1,
            explanation: 'Oversized steps bounce across loss valley walls instead of descending smoothly to a minimum.',
            difficulty: 'Beginner',
          },
        ],
      },
    },
    {
      slug: 'data-science',
      name: 'Data Science',
      category: 'Analytics',
      difficulty: 'Intermediate',
      description: 'Statistical inference, exploratory analysis, feature pipelines, and visual storytelling.',
      imageUrl: '/src/assets/images/hub_data_science_module_1797962451447.jpg',
      accentHex: '#00E5FF',
      topics: [
        {
          title: 'Exploratory Data Analysis',
          description: 'Distributions, outlier detection, missingness patterns, and correlation diagnostics.',
          difficulty: 'Beginner',
          estimatedMinutes: 35,
          content:
            'Before modeling, inspect distributions via histograms, quantiles, and IQR fences. Distinguish Missing Completely at Random (MCAR) from informative missingness, and check both Pearson (linear) and Spearman (monotonic) correlations.',
        },
        {
          title: 'Hypothesis Testing & Inference',
          description: 'p-values, confidence intervals, A/B experimentation, and statistical power.',
          difficulty: 'Intermediate',
          estimatedMinutes: 45,
          content:
            'Rigorous experiments define null hypotheses, significance alpha, and minimum detectable effect sizes before collecting samples. Confidence intervals convey both magnitude and precision, preventing over-reliance on isolated p-value thresholds.',
        },
      ],
      course: {
        title: 'Statistical Data Science',
        description: 'Turn messy real-world datasets into reproducible analytical decisions.',
        level: 'Intermediate',
        durationHours: 12,
        modulesCount: 6,
      },
      assessment: {
        title: 'Data Science & Inference Quiz',
        description: 'Check understanding of distributions, bias, and statistical testing.',
        difficulty: 'Intermediate',
        durationMinutes: 10,
        questions: [
          {
            questionText: 'For a strongly right-skewed income dataset with extreme outliers, which measure best represents the typical value?',
            options: ['Arithmetic mean', 'Median', 'Range', 'Variance'],
            correctIndex: 1,
            explanation: 'The median is robust to extreme high-value outliers that pull the mean upward.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'What does a 95% confidence interval strictly indicate?',
            options: [
              'There is a 95% chance the parameter moves inside it tomorrow',
              '95% of intervals built by repeating the sampling procedure will capture the true parameter',
              '95% of individual data points lie inside the interval',
              'The null hypothesis is 95% proven',
            ],
            correctIndex: 1,
            explanation: 'Confidence describes long-run coverage reliability of the estimation procedure across repeated random samples.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Which correlation coefficient captures monotonic nonlinear relationships using ranks?',
            options: ['Pearson r', 'Spearman rho', 'R-squared', 'Chi-square'],
            correctIndex: 1,
            explanation: 'Spearman rho computes Pearson correlation on ranked values, capturing strictly monotonic curves.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Why must feature scaling fit parameters strictly on training data before transforming test data?',
            options: [
              'To avoid data leakage from the test distribution into training',
              'Test data cannot hold floating point numbers',
              'Scaling takes less time on test sets',
              'Cross-validation requires unscaled test sets',
            ],
            correctIndex: 0,
            explanation: 'Computing mean or standard deviation across the full dataset leaks test-set information into the pipeline.',
            difficulty: 'Advanced',
          },
          {
            questionText: 'Which type of error occurs when a test rejects a true null hypothesis (false positive)?',
            options: ['Type I error', 'Type II error', 'Sampling bias', 'Multicollinearity'],
            correctIndex: 0,
            explanation: 'Type I error (alpha) is falsely detecting an effect when the null hypothesis is actually true.',
            difficulty: 'Beginner',
          },
        ],
      },
    },
    {
      slug: 'mathematics',
      name: 'Mathematics',
      category: 'Foundations',
      difficulty: 'Intermediate',
      description: 'Linear algebra, multivariable calculus, probability theory, and discrete optimization.',
      imageUrl: '',
      accentHex: '#007BFF',
      topics: [
        {
          title: 'Linear Algebra for AI',
          description: 'Vector spaces, eigenvalues, SVD, projections, and matrix decompositions.',
          difficulty: 'Intermediate',
          estimatedMinutes: 50,
          content:
            'Matrices represent linear transformations of vector spaces. Eigenvalues measure stretch factors along invariant directions, and Singular Value Decomposition (SVD) factorizes any real matrix into U Sigma V^T for dimensionality reduction and PCA.',
        },
        {
          title: 'Probability & Bayes Theorem',
          description: 'Conditional probability, Bayes updates, expectations, and key distributions.',
          difficulty: 'Beginner',
          estimatedMinutes: 40,
          content:
            'Bayes theorem P(A|B) = P(B|A)P(A)/P(B) provides the disciplined rule for updating beliefs in light of new evidence. Master Gaussian, Bernoulli, Binomial, and Poisson distributions for modeling uncertainty.',
        },
      ],
      course: {
        title: 'Mathematics for Intelligent Systems',
        description: 'Build geometric intuition for linear algebra, calculus, and Bayesian reasoning.',
        level: 'Intermediate',
        durationHours: 15,
        modulesCount: 7,
      },
      assessment: {
        title: 'Applied Mathematics Check',
        description: 'Assess fluency in linear transformations, calculus gradients, and probability.',
        difficulty: 'Intermediate',
        durationMinutes: 12,
        questions: [
          {
            questionText: 'What is the geometric meaning of the determinant of a 2x2 transformation matrix?',
            options: [
              'The signed area scaling factor applied by the transformation',
              'The length of the first row vector',
              'The trace divided by two',
              'The inverse of the angle between axes',
            ],
            correctIndex: 0,
            explanation: 'The determinant measures how strongly a linear transformation expands, shrinks, or flips oriented area.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'If two vectors are orthogonal, what is their dot product?',
            options: ['1', '-1', '0', 'Infinity'],
            correctIndex: 2,
            explanation: 'Because cos(90 deg) = 0, orthogonal vectors have a dot product equal to zero.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'The gradient vector of a differentiable scalar function points in the direction of:',
            options: ['Steepest ascent', 'Steepest descent', 'Constant contour', 'Maximum curvature only'],
            correctIndex: 0,
            explanation: 'The gradient points in the direction of fastest increase; gradient descent steps in its negative direction.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'If P(A|B) = P(A), what does this say about events A and B?',
            options: ['They are mutually exclusive', 'They are independent', 'B causes A', 'P(B) must be zero'],
            correctIndex: 1,
            explanation: 'Independence means observing B does not alter the probability of A.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'Which decomposition generalizes eigendecomposition to non-square rectangular matrices?',
            options: ['LU Decomposition', 'Singular Value Decomposition (SVD)', 'Cholesky Decomposition', 'Fourier Series'],
            correctIndex: 1,
            explanation: 'SVD exists for every real or complex m x n matrix, underpinning PCA and low-rank approximations.',
            difficulty: 'Advanced',
          },
        ],
      },
    },
    {
      slug: 'computer-science',
      name: 'Computer Science',
      category: 'Core Engineering',
      difficulty: 'Intermediate',
      description: 'Operating systems, networking protocols, memory management, and distributed architecture.',
      imageUrl: '',
      accentHex: '#00E5FF',
      topics: [
        {
          title: 'Systems & Concurrency',
          description: 'ACID transactions, indexing, caching strategies, and distributed reliability.',
          difficulty: 'Intermediate',
          estimatedMinutes: 45,
          content:
            'Reliable systems balance Atomicity, Consistency, Isolation, and Durability alongside low-latency indexing and multi-tier caching. Understanding read/write amplification and replication tradeoffs anchors modern architecture.',
        },
        {
          title: 'Operating Systems & Networking',
          description: 'Processes vs threads, scheduling, virtual memory, TCP/IP, and HTTP.',
          difficulty: 'Intermediate',
          estimatedMinutes: 45,
          content:
            'Processes maintain isolated virtual address spaces, whereas threads share memory within a process and demand synchronization primitives. Over networks, TCP guarantees ordered reliable delivery through handshakes, congestion control, and retransmissions.',
        },
      ],
      course: {
        title: 'Systems & Architecture Core',
        description: 'Deepen intuition across OS internals, networking, and distributed reliability.',
        level: 'Intermediate',
        durationHours: 13,
        modulesCount: 6,
      },
      assessment: {
        title: 'Computer Science Systems Exam',
        description: 'Test core knowledge of concurrency, indexing, threads, and TCP/IP.',
        difficulty: 'Intermediate',
        durationMinutes: 12,
        questions: [
          {
            questionText: 'Which property of ACID ensures that completed transactions survive power loss?',
            options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
            correctIndex: 3,
            explanation: 'Durability commits state changes to persistent storage so crashes cannot erase them.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'What is the primary distinction between a process and a thread?',
            options: [
              'Threads share the parent process memory space while processes have isolated memory',
              'Processes cannot perform network I/O',
              'Threads cannot run on multiple CPU cores',
              'Processes never use the OS scheduler',
            ],
            correctIndex: 0,
            explanation: 'Threads inside a process share heap and address space, enabling lightweight communication but requiring careful synchronization.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'Why do B-tree indexes perform well for range queries?',
            options: [
              'They store keys in sorted order across balanced tree leaves',
              'They hash every value randomly',
              'They bypass disk I/O completely',
              'They delete duplicate rows automatically',
            ],
            correctIndex: 0,
            explanation: 'Sorted keys and linked leaf pages let B-trees locate the range start in O(log n) and scan sequentially.',
            difficulty: 'Intermediate',
          },
          {
            questionText: 'Which transport protocol guarantees ordered, reliable delivery of byte streams?',
            options: ['UDP', 'TCP', 'ICMP', 'ARP'],
            correctIndex: 1,
            explanation: 'TCP uses sequence numbers, acknowledgments, and retransmissions to ensure reliable ordered delivery.',
            difficulty: 'Beginner',
          },
          {
            questionText: 'What problem does the CAP theorem state a distributed system must resolve during a network partition?',
            options: [
              'Choose between consistency and availability',
              'Choose between binary and JSON formatting',
              'Disable encryption temporarily',
              'Increase CPU clock frequency',
            ],
            correctIndex: 0,
            explanation: 'When a network partition occurs, nodes cannot simultaneously guarantee both linearizable consistency and total availability.',
            difficulty: 'Advanced',
          },
        ],
      },
    },
  ];

  for (const s of subjectDefs) {
    const subjId = nextId(store, 'subjects');
    store.subjects.push({
      id: subjId,
      slug: s.slug,
      name: s.name,
      description: s.description,
      category: s.category,
      difficulty: s.difficulty,
      imageUrl: s.imageUrl,
      accentHex: s.accentHex,
      createdAt: now,
    });

    const createdTopicIds: number[] = [];
    for (let i = 0; i < s.topics.length; i++) {
      const t = s.topics[i];
      const topicId = nextId(store, 'topics');
      store.topics.push({
        id: topicId,
        subjectId: subjId,
        title: t.title,
        description: t.description,
        orderIndex: i + 1,
        difficulty: t.difficulty,
        estimatedMinutes: t.estimatedMinutes,
        content: t.content,
      });
      createdTopicIds.push(topicId);
    }

    store.courses.push({
      id: nextId(store, 'courses'),
      subjectId: subjId,
      title: s.course.title,
      description: s.course.description,
      level: s.course.level,
      durationHours: s.course.durationHours,
      modulesCount: s.course.modulesCount,
    });

    const assessmentId = nextId(store, 'assessments');
    store.assessments.push({
      id: assessmentId,
      title: s.assessment.title,
      description: s.assessment.description,
      subjectId: subjId,
      topicId: createdTopicIds[0] ?? null,
      difficulty: s.assessment.difficulty,
      durationMinutes: s.assessment.durationMinutes,
      totalQuestions: s.assessment.questions.length,
      createdByUserId: 1,
      isAiGenerated: false,
      createdAt: now,
    });

    for (let i = 0; i < s.assessment.questions.length; i++) {
      const q = s.assessment.questions[i];
      store.questions.push({
        id: nextId(store, 'questions'),
        assessmentId,
        topicId: createdTopicIds[Math.min(i, createdTopicIds.length - 1)] ?? null,
        questionText: q.questionText,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        difficulty: q.difficulty,
        orderIndex: i + 1,
      });
    }
  }

  const aiSubj = store.subjects.find((x) => x.slug === 'artificial-intelligence');
  const mlSubj = store.subjects.find((x) => x.slug === 'machine-learning');

  if (aiSubj) {
    store.materials.push({
      id: nextId(store, 'materials'),
      userId: 1,
      subjectId: aiSubj.id,
      title: 'Transformer Self-Attention Notes',
      fileName: 'transformer_attention_notes.txt',
      mimeType: 'text/plain',
      extractedText:
        'Self-attention computes dynamic relevance weights across all tokens in a sequence. Each input vector is projected into Query (Q), Key (K), and Value (V) representations. Scaled dot-product attention calculates Softmax((Q K^T) / sqrt(d_k)) V. Dividing by sqrt(d_k) keeps variance controlled so softmax does not saturate. Multi-head attention runs parallel projections across distinct subspaces and concatenates outputs before a final linear transform. Positional encodings supply token sequence order because pure attention is permutation invariant.',
      summary:
        '- Q, K, V projections allow every token to weigh context across the full sequence.\n- Scaling by sqrt(d_k) prevents vanishing gradients in softmax.\n- Multi-head attention captures multiple semantic and syntactic relationships simultaneously.\n- Positional encodings restore sequence order awareness.',
      wordCount: 74,
      isShared: true,
      createdAt: now,
    });
  }

  if (mlSubj) {
    store.materials.push({
      id: nextId(store, 'materials'),
      userId: 1,
      subjectId: mlSubj.id,
      title: 'Regularization & Bias-Variance Guide',
      fileName: 'regularization_guide.txt',
      mimeType: 'text/plain',
      extractedText:
        'Machine learning generalization hinges on balancing bias and variance. High bias causes underfitting where models fail to capture underlying trends on both training and validation splits. High variance causes overfitting where models memorize training noise and degrade on unseen data. Ridge (L2) regularization penalizes the sum of squared weights, shrinking correlated features gracefully. Lasso (L1) regularization penalizes absolute weight magnitudes and drives irrelevant coefficients exactly to zero, enabling automatic feature selection. Cross-validation estimates out-of-sample error reliably.',
      summary:
        '- Underfitting reflects high bias; overfitting reflects high variance.\n- L2 (Ridge) shrinks weights smoothly for correlated features.\n- L1 (Lasso) induces sparsity by zeroing weak coefficients.\n- K-fold cross-validation provides dependable generalization estimates.',
      wordCount: 80,
      isShared: true,
      createdAt: now,
    });
  }

  recomputeRecommendationsForUser(store, 1);
  return store;
}

export function getMemoryStore(): MemoryStore {
  if (!globalThis._starkMemoryStore) {
    globalThis._starkMemoryStore = createSeededStore();
  }
  return globalThis._starkMemoryStore;
}

export function recomputeRecommendationsForUser(store: MemoryStore, userId: number): void {
  const userProgress = store.progress.filter((p) => p.userId === userId);
  const userAttempts = store.attempts.filter((a) => a.userId === userId);
  store.recommendations = store.recommendations.filter((r) => r.userId !== userId);

  const weakTopicSet = new Map<string, number>();
  const subjectScores = new Map<number, number[]>();

  for (const att of userAttempts) {
    const assessment = store.assessments.find((a) => a.id === att.assessmentId);
    if (assessment?.subjectId) {
      const list = subjectScores.get(assessment.subjectId) ?? [];
      list.push(att.scorePercent);
      subjectScores.set(assessment.subjectId, list);
    }
    for (const wt of att.weakTopics) {
      weakTopicSet.set(wt, (weakTopicSet.get(wt) ?? 0) + 1);
    }
  }

  const created: RecommendationRow[] = [];
  const now = new Date();

  for (const [subjId, scores] of subjectScores.entries()) {
    const subj = store.subjects.find((s) => s.id === subjId);
    if (!subj) continue;
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const subjTopics = store.topics
      .filter((t) => t.subjectId === subjId)
      .sort((a, b) => a.orderIndex - b.orderIndex);

    if (avg < 50) {
      const beginnerTopic = subjTopics.find((t) => t.difficulty === 'Beginner') ?? subjTopics[0];
      created.push({
        id: nextId(store, 'recommendations'),
        userId,
        subjectId: subj.id,
        topicId: beginnerTopic?.id ?? null,
        title: `Rebuild ${subj.name} fundamentals`,
        rationale: `Your average score in ${subj.name} is ${Math.round(avg)}%. Start with beginner lessons and targeted practice quizzes before advancing.`,
        recommendedLevel: 'Beginner',
        priority: 'high',
        actionType: 'lesson',
        status: 'active',
        createdAt: now,
      });
    } else if (avg >= 85) {
      const advancedTopic =
        subjTopics.find((t) => t.difficulty === 'Advanced') ?? subjTopics[subjTopics.length - 1];
      created.push({
        id: nextId(store, 'recommendations'),
        userId,
        subjectId: subj.id,
        topicId: advancedTopic?.id ?? null,
        title: `Advance to mastery in ${subj.name}`,
        rationale: `Strong performance at ${Math.round(avg)}% average. Unlock advanced topics and challenge yourself with higher-difficulty assessments.`,
        recommendedLevel: 'Advanced',
        priority: 'medium',
        actionType: 'advance',
        status: 'active',
        createdAt: now,
      });
    } else {
      const midTopic = subjTopics.find((t) => t.difficulty === 'Intermediate') ?? subjTopics[0];
      created.push({
        id: nextId(store, 'recommendations'),
        userId,
        subjectId: subj.id,
        topicId: midTopic?.id ?? null,
        title: `Reinforce intermediate ${subj.name}`,
        rationale: `Averaging ${Math.round(avg)}% in ${subj.name}. Focused practice sets will help push accuracy past 85%.`,
        recommendedLevel: 'Intermediate',
        priority: 'medium',
        actionType: 'practice',
        status: 'active',
        createdAt: now,
      });
    }
  }

  for (const [weakTitle, freq] of weakTopicSet.entries()) {
    const matched = store.topics.find((t) => t.title.toLowerCase() === weakTitle.toLowerCase());
    if (matched) {
      created.push({
        id: nextId(store, 'recommendations'),
        userId,
        subjectId: matched.subjectId,
        topicId: matched.id,
        title: `Review weak topic: ${matched.title}`,
        rationale: `Flagged across ${freq} missed question${freq > 1 ? 's' : ''}. Re-read chapter notes and run a 5-question check.`,
        recommendedLevel: matched.difficulty,
        priority: 'high',
        actionType: 'practice',
        status: 'active',
        createdAt: now,
      });
    }
  }

  if (created.length === 0) {
    const completedIds = new Set(userProgress.filter((p) => p.status === 'completed').map((p) => p.topicId));
    const starterTopics = store.topics.filter((t) => !completedIds.has(t.id)).slice(0, 3);
    for (const t of starterTopics) {
      const subj = store.subjects.find((s) => s.id === t.subjectId);
      created.push({
        id: nextId(store, 'recommendations'),
        userId,
        subjectId: t.subjectId,
        topicId: t.id,
        title: `Begin ${t.title}`,
        rationale: `Complete this ${t.difficulty.toLowerCase()} ${subj?.name ?? 'core'} module and take its diagnostic quiz to calibrate your personalized path.`,
        recommendedLevel: t.difficulty,
        priority: 'high',
        actionType: 'lesson',
        status: 'active',
        createdAt: now,
      });
    }
  }

  store.recommendations.push(...created.slice(0, 6));
}
