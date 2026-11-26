-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'RETURNED', 'GRADED');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('SINGLE', 'MULTI', 'TRUE_FALSE', 'SHORT_TEXT', 'LONG_TEXT', 'RATING', 'LIKERT');

-- CreateEnum
CREATE TYPE "AssessmentPurpose" AS ENUM ('PRE_TEST', 'LESSON_QUIZ', 'POST_TEST', 'SATISFACTION');

-- CreateEnum
CREATE TYPE "ShowResults" AS ENUM ('IMMEDIATE', 'AFTER_CLOSE', 'NEVER');

-- CreateEnum
CREATE TYPE "AttemptState" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED');

-- AlterTable
ALTER TABLE "programs" ADD COLUMN     "certificate_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "certificate_hours" INTEGER,
ADD COLUMN     "certificate_rule" JSONB;

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instructions" JSONB,
    "due_at" TIMESTAMPTZ(3),
    "due_after_days" INTEGER,
    "max_score" INTEGER NOT NULL DEFAULT 100,
    "pass_score" INTEGER,
    "allow_late" BOOLEAN NOT NULL DEFAULT true,
    "submission_types" TEXT[] DEFAULT ARRAY['TEXT']::TEXT[],
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "text" VARCHAR(20000),
    "link" VARCHAR(1000),
    "file_key" VARCHAR(400),
    "file_name" VARCHAR(255),
    "mime" VARCHAR(120),
    "size" INTEGER,
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "score" INTEGER,
    "feedback" VARCHAR(5000),
    "graded_by_id" UUID,
    "graded_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_templates" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "root_id" UUID,
    "created_by_id" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assessment_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_questions" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "type" "QuestionType" NOT NULL,
    "prompt" VARCHAR(2000) NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "points" INTEGER NOT NULL DEFAULT 1,
    "config" JSONB,
    "outcome_tag" VARCHAR(80),
    "pair_key" VARCHAR(80),

    CONSTRAINT "assessment_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_options" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "label" VARCHAR(500) NOT NULL,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "assessment_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "cohort_id" UUID,
    "lesson_id" UUID,
    "purpose" "AssessmentPurpose" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "opens_at" TIMESTAMPTZ(3),
    "closes_at" TIMESTAMPTZ(3),
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "max_attempts" INTEGER NOT NULL DEFAULT 1,
    "time_limit_s" INTEGER,
    "pass_score" INTEGER,
    "show_results" "ShowResults" NOT NULL DEFAULT 'IMMEDIATE',
    "is_anonymous" BOOLEAN NOT NULL DEFAULT false,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_attempts" (
    "id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "attempt_no" INTEGER NOT NULL,
    "status" "AttemptState" NOT NULL DEFAULT 'IN_PROGRESS',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ(3),
    "auto_score" DOUBLE PRECISION,
    "manual_score" DOUBLE PRECISION,
    "final_score" DOUBLE PRECISION,
    "max_score" DOUBLE PRECISION,
    "score_pct" DOUBLE PRECISION,
    "passed" BOOLEAN,

    CONSTRAINT "assessment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_answers" (
    "attempt_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "option_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "text" VARCHAR(10000),
    "number_value" INTEGER,
    "score" DOUBLE PRECISION,
    "graded_by_id" UUID,

    CONSTRAINT "assessment_answers_pkey" PRIMARY KEY ("attempt_id","question_id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "serial" VARCHAR(20) NOT NULL,
    "recipient_name" VARCHAR(200) NOT NULL,
    "program_title" VARCHAR(250) NOT NULL,
    "hours" INTEGER,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "revoke_reason" VARCHAR(300),

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignments_lesson_id_idx" ON "assignments"("lesson_id");

-- CreateIndex
CREATE INDEX "submissions_status_submitted_at_idx" ON "submissions"("status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_assignment_id_enrollment_id_attempt_no_key" ON "submissions"("assignment_id", "enrollment_id", "attempt_no");

-- CreateIndex
CREATE INDEX "assessment_templates_root_id_version_idx" ON "assessment_templates"("root_id", "version");

-- CreateIndex
CREATE INDEX "assessment_questions_template_id_position_idx" ON "assessment_questions"("template_id", "position");

-- CreateIndex
CREATE INDEX "assessment_options_question_id_position_idx" ON "assessment_options"("question_id", "position");

-- CreateIndex
CREATE INDEX "assessments_program_id_purpose_idx" ON "assessments"("program_id", "purpose");

-- CreateIndex
CREATE INDEX "assessment_attempts_enrollment_id_idx" ON "assessment_attempts"("enrollment_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_attempts_assessment_id_enrollment_id_attempt_no_key" ON "assessment_attempts"("assessment_id", "enrollment_id", "attempt_no");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_enrollment_id_key" ON "certificates"("enrollment_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_serial_key" ON "certificates"("serial");

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "assessment_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_options" ADD CONSTRAINT "assessment_options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "assessment_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "assessment_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "program_cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "assessment_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Manual
ALTER TABLE "assignments" ADD CONSTRAINT assignments_scores CHECK ("max_score" > 0 AND ("pass_score" IS NULL OR "pass_score" BETWEEN 0 AND "max_score") AND "max_attempts" >= 1);
ALTER TABLE "submissions" ADD CONSTRAINT submissions_score CHECK ("score" IS NULL OR "score" >= 0);
ALTER TABLE "assessments" ADD CONSTRAINT assessments_settings CHECK ("max_attempts" >= 1 AND ("pass_score" IS NULL OR "pass_score" BETWEEN 0 AND 100) AND ("time_limit_s" IS NULL OR "time_limit_s" > 0));
ALTER TABLE "assessment_questions" ADD CONSTRAINT questions_points CHECK ("points" >= 0);
-- Issued certificates are a record: never deleted, only revoked.
CREATE TRIGGER certificates_no_delete BEFORE DELETE ON "certificates" FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
