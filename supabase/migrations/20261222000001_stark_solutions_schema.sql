-- STARK SOLUTIONS (StudyAI) initial PostgreSQL schema for Supabase
-- Safe, idempotent creation matching Drizzle schema in src/db/schema.ts

create table if not exists public.users (
  id serial primary key,
  uid text not null unique,
  email text not null,
  display_name text not null default 'Learner',
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  learning_level text not null default 'Intermediate',
  daily_goal_minutes integer not null default 60,
  streak_days integer not null default 0,
  total_hours real not null default 0,
  bio text not null default '',
  avatar_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id serial primary key,
  slug text not null unique,
  name text not null,
  description text not null,
  category text not null,
  difficulty text not null default 'Intermediate',
  image_url text not null default '',
  accent_hex text not null default '#00E5FF',
  created_at timestamptz not null default now()
);

create table if not exists public.topics (
  id serial primary key,
  subject_id integer not null references public.subjects(id) on delete cascade,
  title text not null,
  description text not null,
  order_index integer not null default 1,
  difficulty text not null default 'Beginner',
  estimated_minutes integer not null default 30,
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.courses (
  id serial primary key,
  subject_id integer not null references public.subjects(id) on delete cascade,
  title text not null,
  description text not null,
  level text not null default 'Beginner',
  duration_hours real not null default 8,
  modules_count integer not null default 6,
  created_by_user_id integer references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.teacher_classes (
  id serial primary key,
  name text not null,
  subject_id integer not null references public.subjects(id) on delete cascade,
  teacher_user_id integer not null references public.users(id) on delete cascade,
  join_code text not null unique,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.class_enrollments (
  id serial primary key,
  class_id integer not null references public.teacher_classes(id) on delete cascade,
  student_user_id integer not null references public.users(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  constraint class_student_unique unique (class_id, student_user_id)
);

create table if not exists public.assessments (
  id serial primary key,
  title text not null,
  description text not null default '',
  subject_id integer not null references public.subjects(id) on delete cascade,
  topic_id integer references public.topics(id) on delete set null,
  difficulty text not null default 'Intermediate',
  duration_minutes integer not null default 15,
  total_questions integer not null default 5,
  created_by_user_id integer references public.users(id) on delete set null,
  is_ai_generated boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id serial primary key,
  assessment_id integer not null references public.assessments(id) on delete cascade,
  topic_id integer references public.topics(id) on delete set null,
  question_text text not null,
  options jsonb not null,
  correct_index integer not null,
  explanation text not null,
  difficulty text not null default 'Intermediate',
  order_index integer not null default 1
);

create table if not exists public.assessment_attempts (
  id serial primary key,
  assessment_id integer not null references public.assessments(id) on delete cascade,
  user_id integer not null references public.users(id) on delete cascade,
  score_percent real not null,
  correct_count integer not null,
  total_count integer not null,
  difficulty_achieved text not null default 'Intermediate',
  duration_sec integer not null default 0,
  weak_topics jsonb not null default '[]'::jsonb,
  completed_at timestamptz not null default now()
);

create table if not exists public.student_answers (
  id serial primary key,
  assessment_id integer not null references public.assessments(id) on delete cascade,
  attempt_id integer not null references public.assessment_attempts(id) on delete cascade,
  user_id integer not null references public.users(id) on delete cascade,
  question_id integer not null references public.questions(id) on delete cascade,
  selected_index integer not null,
  is_correct boolean not null,
  time_spent_sec integer not null default 0,
  answered_at timestamptz not null default now()
);

create table if not exists public.learning_progress (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  subject_id integer not null references public.subjects(id) on delete cascade,
  topic_id integer not null references public.topics(id) on delete cascade,
  status text not null default 'not_started',
  mastery_score real not null default 0,
  time_spent_minutes integer not null default 0,
  last_accessed_at timestamptz not null default now(),
  constraint user_topic_progress_unique unique (user_id, topic_id)
);

create table if not exists public.recommendations (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  subject_id integer references public.subjects(id) on delete set null,
  topic_id integer references public.topics(id) on delete set null,
  title text not null,
  rationale text not null,
  recommended_level text not null default 'Intermediate',
  priority text not null default 'high',
  action_type text not null default 'lesson',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.study_materials (
  id serial primary key,
  user_id integer references public.users(id) on delete set null,
  subject_id integer references public.subjects(id) on delete set null,
  title text not null,
  file_name text not null,
  mime_type text not null default 'application/pdf',
  extracted_text text not null default '',
  summary text not null default '',
  word_count integer not null default 0,
  is_shared boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.tutor_messages (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  role text not null,
  content text not null,
  topic_context text not null default 'General',
  created_at timestamptz not null default now()
);

create table if not exists public.contact_inquiries (
  id serial primary key,
  name text not null,
  email text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security on every table
alter table public.users enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.courses enable row level security;
alter table public.teacher_classes enable row level security;
alter table public.class_enrollments enable row level security;
alter table public.assessments enable row level security;
alter table public.questions enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.student_answers enable row level security;
alter table public.learning_progress enable row level security;
alter table public.recommendations enable row level security;
alter table public.study_materials enable row level security;
alter table public.tutor_messages enable row level security;
alter table public.contact_inquiries enable row level security;

-- Public read policies for non-sensitive catalog data
create policy "Public read subjects" on public.subjects for select using (true);
create policy "Public read courses" on public.courses for select using (true);
create policy "Authenticated read topics" on public.topics for select to authenticated using (true);
create policy "Authenticated read assessments" on public.assessments for select to authenticated using (true);

-- User-scoped access policies (when authenticated with Supabase Auth)
create policy "Users view own profile" on public.users
  for select to authenticated using (uid = auth.uid()::text);

create policy "Users update own profile" on public.users
  for update to authenticated using (uid = auth.uid()::text)
  with check (uid = auth.uid()::text);

create policy "Users view own progress" on public.learning_progress
  for select to authenticated using (
    user_id in (select id from public.users where uid = auth.uid()::text)
  );

create policy "Users view own attempts" on public.assessment_attempts
  for select to authenticated using (
    user_id in (select id from public.users where uid = auth.uid()::text)
  );

create policy "Users view own recommendations" on public.recommendations
  for select to authenticated using (
    user_id in (select id from public.users where uid = auth.uid()::text)
  );

create policy "Users view own tutor messages" on public.tutor_messages
  for select to authenticated using (
    user_id in (select id from public.users where uid = auth.uid()::text)
  );

create policy "Users view own or shared study materials" on public.study_materials
  for select to authenticated using (
    is_shared = true or user_id in (select id from public.users where uid = auth.uid()::text)
  );

create policy "Anyone can submit contact inquiry" on public.contact_inquiries
  for insert with check (true);
