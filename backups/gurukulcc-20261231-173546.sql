--
-- PostgreSQL database dump
--

\restrict ZnjXtS0fu4doeeu7iNa4gHihaLbcYznbeOnSYyJVXicCtM34jhCwHSQQG7WivU5

-- Dumped from database version 18.7 (70668ff2)
-- Dumped by pg_dump version 19.0 (Debian 19.0-2.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: batch_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.batch_status AS ENUM (
    'DRAFT',
    'UPCOMING',
    'ACTIVE',
    'COMPLETED',
    'ARCHIVED'
);


--
-- Name: course_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.course_status AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'ARCHIVED'
);


--
-- Name: discount_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.discount_type AS ENUM (
    'PERCENTAGE',
    'FIXED'
);


--
-- Name: enrollment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enrollment_status AS ENUM (
    'ACTIVE',
    'EXPIRED',
    'CANCELLED',
    'PENDING'
);


--
-- Name: lesson_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.lesson_type AS ENUM (
    'VIDEO',
    'LIVE',
    'RECORDED'
);


--
-- Name: material_scope; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.material_scope AS ENUM (
    'BATCH',
    'SUBJECT',
    'CHAPTER',
    'LESSON'
);


--
-- Name: payment_method; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_method AS ENUM (
    'upi_gpay',
    'upi_phonepe',
    'card',
    'netbanking',
    'wallet'
);


--
-- Name: payment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_status AS ENUM (
    'CREATED',
    'PENDING',
    'SUCCESS',
    'FAILED',
    'REFUNDED',
    'CANCELLED'
);


--
-- Name: role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.role AS ENUM (
    'USER',
    'TEACHER',
    'ADMIN',
    'SUPER_ADMIN'
);


--
-- Name: test_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.test_status AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'ARCHIVED'
);


--
-- Name: test_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.test_type AS ENUM (
    'tests',
    'quiz',
    'pyq'
);


--
-- Name: user_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_status AS ENUM (
    'PENDING_VERIFICATION',
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED',
    'FROZEN',
    'BANNED',
    'ARCHIVED',
    'CLOSED',
    'UNDER_REVIEW'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: auth_rate_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_rate_limits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auth_id uuid,
    email character varying,
    phone character varying,
    ip_address character varying(50) NOT NULL,
    limit_type character varying(50) NOT NULL,
    attempt_count integer DEFAULT 0,
    window_start timestamp without time zone NOT NULL,
    window_end timestamp without time zone NOT NULL,
    is_blocked boolean DEFAULT false,
    blocked_reason character varying(255),
    blocked_until timestamp without time zone,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: auths; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auths (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying NOT NULL,
    phone character varying,
    is_email_verified boolean DEFAULT false,
    is_phone_verified boolean DEFAULT false,
    password character varying,
    password_changed_at timestamp without time zone,
    metadata jsonb,
    consent_at timestamp without time zone,
    retention_until_at timestamp without time zone,
    email_verified_at timestamp without time zone,
    phone_verified_at timestamp without time zone,
    last_login_at timestamp without time zone,
    last_activity_at timestamp without time zone,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    role public.role DEFAULT 'USER'::public.role NOT NULL
);


--
-- Name: batch_courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batch_courses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    batch_id uuid NOT NULL,
    course_id uuid NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(180) NOT NULL,
    code character varying(50) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    start_date timestamp without time zone,
    end_date timestamp without time zone,
    status public.batch_status DEFAULT 'DRAFT'::public.batch_status NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: coupons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    course_id uuid,
    description character varying(255) DEFAULT ''::character varying NOT NULL,
    discount_type public.discount_type NOT NULL,
    discount_value integer NOT NULL,
    max_discount_paise integer,
    min_order_amount_paise integer DEFAULT 0 NOT NULL,
    max_uses integer,
    used_count integer DEFAULT 0 NOT NULL,
    is_public boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    starts_at timestamp without time zone,
    expires_at timestamp without time zone,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_enrollments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    payment_order_id uuid,
    medium character varying(50) DEFAULT 'Hinglish'::character varying NOT NULL,
    status public.enrollment_status DEFAULT 'ACTIVE'::public.enrollment_status NOT NULL,
    enrolled_at timestamp without time zone DEFAULT now() NOT NULL,
    valid_from timestamp without time zone DEFAULT now() NOT NULL,
    valid_until timestamp without time zone NOT NULL,
    completed_lectures_count integer DEFAULT 0 NOT NULL,
    total_lectures_count integer DEFAULT 0 NOT NULL,
    progress_percent integer DEFAULT 0 NOT NULL,
    last_watched_lesson_id uuid,
    last_watched_at timestamp without time zone,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    batch_id uuid
);


--
-- Name: course_faculties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_faculties (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    faculty_id uuid NOT NULL,
    role character varying(100) DEFAULT 'Faculty'::character varying NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_lessons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_lessons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    section_id uuid NOT NULL,
    faculty_id uuid,
    lecture_number integer NOT NULL,
    title character varying(255) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    lesson_type public.lesson_type DEFAULT 'VIDEO'::public.lesson_type NOT NULL,
    video_url character varying(1000) NOT NULL,
    thumbnail_url character varying(500) DEFAULT ''::character varying NOT NULL,
    duration_sec integer DEFAULT 0 NOT NULL,
    slide_pdf_url character varying(1000),
    slide_pdf_title character varying(255),
    slide_pdf_pages integer,
    slide_pdf_size_bytes integer,
    is_free_preview boolean DEFAULT false NOT NULL,
    published_at timestamp without time zone DEFAULT now() NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_materials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_materials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    subject_id uuid,
    section_id uuid,
    lesson_id uuid,
    title character varying(255) NOT NULL,
    category character varying(100) NOT NULL,
    scope public.material_scope DEFAULT 'CHAPTER'::public.material_scope NOT NULL,
    file_url character varying(1000) NOT NULL,
    page_count integer DEFAULT 0 NOT NULL,
    file_size_bytes integer DEFAULT 0 NOT NULL,
    is_free_preview boolean DEFAULT false NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    chapter_number integer NOT NULL,
    title character varying(255) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    category character varying(100) DEFAULT 'Core'::character varying NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    is_free_preview boolean DEFAULT false NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_subjects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    faculty_id uuid,
    title character varying(180) NOT NULL,
    slug character varying(180) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    icon_url character varying(500) DEFAULT ''::character varying NOT NULL,
    color_hex character varying(20) DEFAULT '#2563EB'::character varying NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: course_timetables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_timetables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    subject_id uuid,
    faculty_id uuid,
    title character varying(255) NOT NULL,
    day_of_week character varying(20),
    session_date timestamp without time zone,
    start_time character varying(20) NOT NULL,
    end_time character varying(20) NOT NULL,
    session_type character varying(50) DEFAULT 'LIVE'::character varying NOT NULL,
    meeting_url character varying(1000),
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.courses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug character varying(160) NOT NULL,
    title character varying(255) NOT NULL,
    subtitle character varying(500) DEFAULT ''::character varying NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    thumbnail_url character varying(500) DEFAULT ''::character varying NOT NULL,
    banner_url character varying(500) DEFAULT ''::character varying NOT NULL,
    category character varying(100) NOT NULL,
    class_level character varying(80) NOT NULL,
    board character varying(100) DEFAULT 'All Boards'::character varying NOT NULL,
    language character varying(80) DEFAULT 'Hinglish'::character varying NOT NULL,
    mediums jsonb DEFAULT '["Hinglish"]'::jsonb NOT NULL,
    inclusions jsonb DEFAULT '[]'::jsonb NOT NULL,
    syllabus jsonb DEFAULT '[]'::jsonb NOT NULL,
    original_price_paise integer NOT NULL,
    price_paise integer NOT NULL,
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    is_free boolean DEFAULT false NOT NULL,
    validity_days integer DEFAULT 365 NOT NULL,
    valid_until timestamp without time zone,
    start_date timestamp without time zone,
    end_date timestamp without time zone,
    is_popular boolean DEFAULT false NOT NULL,
    status public.course_status DEFAULT 'PUBLISHED'::public.course_status NOT NULL,
    total_lectures_count integer DEFAULT 0 NOT NULL,
    total_duration_sec integer DEFAULT 0 NOT NULL,
    rating double precision DEFAULT 0 NOT NULL,
    enrolled_count integer DEFAULT 0 NOT NULL,
    metadata jsonb,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: faculties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.faculties (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    title character varying(150) DEFAULT ''::character varying NOT NULL,
    bio text DEFAULT ''::text NOT NULL,
    avatar_url character varying(500) DEFAULT ''::character varying NOT NULL,
    qualification character varying(255) DEFAULT ''::character varying NOT NULL,
    experience_years integer DEFAULT 0 NOT NULL,
    subjects jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: lesson_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lesson_progress (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    course_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    section_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    current_time_sec integer DEFAULT 0 NOT NULL,
    duration_sec integer DEFAULT 0 NOT NULL,
    watched_percent integer DEFAULT 0 NOT NULL,
    is_completed boolean DEFAULT false NOT NULL,
    completed_at timestamp without time zone,
    last_watched_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: material_completions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material_completions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    material_id uuid NOT NULL,
    is_completed boolean DEFAULT true NOT NULL,
    completed_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: one_time_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.one_time_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_id character varying NOT NULL,
    token_type character varying NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: payment_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number character varying(64) NOT NULL,
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    coupon_id uuid,
    coupon_code character varying(50),
    medium character varying(50) NOT NULL,
    payment_method public.payment_method NOT NULL,
    provider character varying(50) NOT NULL,
    provider_order_id character varying(128),
    provider_payment_id character varying(128),
    provider_signature character varying(255),
    currency character varying(10) DEFAULT 'INR'::character varying NOT NULL,
    base_amount_paise integer NOT NULL,
    course_discount_paise integer DEFAULT 0 NOT NULL,
    coupon_discount_paise integer DEFAULT 0 NOT NULL,
    final_amount_paise integer NOT NULL,
    expected_total_amount_paise integer,
    status public.payment_status DEFAULT 'PENDING'::public.payment_status NOT NULL,
    receipt_number character varying(64),
    failure_reason character varying(500),
    paid_at timestamp without time zone,
    gateway_response jsonb,
    metadata jsonb,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_test_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_test_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    test_id uuid NOT NULL,
    test_title character varying(255) NOT NULL,
    test_type public.test_type NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    total_marks integer DEFAULT 0 NOT NULL,
    correct_count integer DEFAULT 0 NOT NULL,
    wrong_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    accuracy_percent integer DEFAULT 0 NOT NULL,
    time_taken_sec integer DEFAULT 0 NOT NULL,
    submitted_at timestamp without time zone DEFAULT now() NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    review_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    subject_breakdown jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_test_bookmarks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_test_bookmarks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    question_id uuid NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_test_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_test_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_id uuid NOT NULL,
    section_id uuid NOT NULL,
    question text NOT NULL,
    options jsonb NOT NULL,
    correct_index integer NOT NULL,
    explanation text DEFAULT ''::text NOT NULL,
    topper_time_sec integer DEFAULT 0 NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_test_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_test_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_id uuid NOT NULL,
    name character varying(180) NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_test_solved_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_test_solved_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_id uuid NOT NULL,
    section character varying(180) NOT NULL,
    marks integer DEFAULT 1 NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    steps jsonb DEFAULT '[]'::jsonb NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: practice_tests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.practice_tests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug character varying(180) NOT NULL,
    type public.test_type NOT NULL,
    title character varying(255) NOT NULL,
    subject character varying(100) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    duration_minutes integer NOT NULL,
    positive_marks integer DEFAULT 4 NOT NULL,
    negative_marks integer DEFAULT 1 NOT NULL,
    year character varying(10),
    chapter character varying(180),
    xp_reward integer,
    badge_label character varying(80) DEFAULT ''::character varying NOT NULL,
    is_highlighted boolean DEFAULT false NOT NULL,
    instructions jsonb DEFAULT '[]'::jsonb NOT NULL,
    status public.test_status DEFAULT 'PUBLISHED'::public.test_status NOT NULL,
    published_at timestamp without time zone DEFAULT now() NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    metadata jsonb,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Name: user_referrals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_referrals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    referrer_id uuid NOT NULL,
    referred_user_id uuid NOT NULL,
    referred_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    CONSTRAINT user_referrals_no_self_referral CHECK ((referrer_id <> referred_user_id))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auth_id uuid NOT NULL,
    referral_code character varying(11) NOT NULL,
    nick_name character varying(12),
    avatar character varying(255) DEFAULT ''::character varying,
    bio character varying(255) DEFAULT ''::character varying,
    status public.user_status DEFAULT 'ACTIVE'::public.user_status,
    status_updated_at timestamp without time zone,
    status_updated_by uuid,
    status_reason character varying(255),
    marketing_consent boolean DEFAULT false,
    accepted_terms_at timestamp without time zone,
    accepted_privacy_at timestamp without time zone,
    updated_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone
);


--
-- Data for Name: auth_rate_limits; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auth_rate_limits (id, auth_id, email, phone, ip_address, limit_type, attempt_count, window_start, window_end, is_blocked, blocked_reason, blocked_until, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: auths; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auths (id, email, phone, is_email_verified, is_phone_verified, password, password_changed_at, metadata, consent_at, retention_until_at, email_verified_at, phone_verified_at, last_login_at, last_activity_at, updated_at, created_at, deleted_at, role) FROM stdin;
7b2a6c98-706d-413a-b6bf-85c7a9fdb669	hello@example.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$dDruyGCVO8GTIiVXy4kPX5LoeawCfgV8cqRyNffFhIs$u7kVHA1eU+legcYdJMPCJ0+F1DmC+oY7LGqwqF2mWfg	\N	\N	2026-12-12 02:16:28.352	\N	\N	\N	\N	\N	\N	2026-12-12 02:16:28.507993	\N	USER
ede5f221-9cca-4912-a97e-3ba6b0e66094	nukul@example.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$GT9aT/2JZy2SH/e0QEuue3qCMAmJCOdset3KZ2cHEcg$pOMlkxYJUMgS3kRRpBUNA6OM0lG/aMCJJKjRbQyPCp8	\N	\N	2026-12-12 04:51:44.488	\N	\N	\N	\N	\N	\N	2026-12-12 04:51:44.638682	\N	USER
b0feb7de-8ee9-43c7-8922-4a315aa41756	testing@example.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$5yJFC63EUS9Xu5XXJm/jqUWAKMC2lebpZGSawIjfpnQ$Plj+HIznOEquLA0hPsbdz2NbhFYkPH0MHpIe8VHkzpI	\N	\N	2026-12-12 09:47:20.881	\N	\N	\N	\N	\N	\N	2026-12-12 09:47:21.031915	\N	USER
df685c87-683f-48ec-958c-8f062a7365e4	aamir1@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$h7vZDYbiqhW/bgOWLc7UDPKyCvhd/2y46VPe7E8QFMg$c2GKM/Xc6YtdoQUbkuCE8k6y2T2Xs3G6WUVszWfPm6w	\N	\N	2026-12-12 13:22:28.82	\N	\N	\N	\N	\N	\N	2026-12-12 13:22:28.97006	\N	USER
5920137f-55fd-464d-bb57-240423b425f8	aamir@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$i9YUv9B1VsRNrsBlBltDJxY1CJtjf3BqsPPxqhGaWG8$jd3/HzyU0zPCVis1cnK0/CFk9UB9CDxZPnu1HuBpsk4	\N	\N	2026-12-12 12:57:53.503	\N	\N	\N	\N	\N	\N	2026-12-12 12:57:53.664022	\N	USER
aa8e1c67-9c50-4625-8ddb-9f4ea27acbad	newuser@example.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$mQh1K9vbaXv1ZpoXzOPklHmLbZ2pYEdGF/CCAG5sLsI$vajQ7SUqFA/YnL6/ucjyjbF5jpCpoeukzxxSuOho86w	\N	\N	2026-12-13 18:09:30.887	\N	\N	\N	\N	\N	\N	2026-12-13 18:09:31.038122	\N	USER
e77ba156-fe0f-4edc-b884-971645a27105	amdahmed0@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$Mw1ZBI9xr0nGB6UsPoz8evdjiTGj1VilrsgDryXlo5Q$Air8LPvXFaA5HM29NVfHQ9iE9a4W+jPg0SnFAv3baBo	\N	\N	2026-12-14 11:11:19.786	\N	\N	\N	\N	\N	\N	2026-12-14 11:11:19.94264	\N	USER
e84d47b8-1ce7-4eac-805e-f06f3ad53865	imnitinkr325@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$yRgcq/nelxecyxUz1AsvwW8ovnPkyXTotji0mZzoPVo$c4Krqy6Rq0I0hL4/o/bd8C0I774QynXbmo4iMPb4cGM	\N	\N	2026-12-14 11:39:29.482	\N	\N	\N	\N	\N	\N	2026-12-14 11:39:29.63128	\N	USER
366a37f9-2cde-4120-a47b-0fd42ec7ca3c	testgurukul123@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$5QbmtmjYzd7FUKV5RZGbtzx24XuamWdYwJy0k632D3c$+dRnmaccgcT5iOki/Kz2D4SePX5/JIywo5EfroDKUZo	\N	\N	2026-12-14 21:11:37.031	\N	\N	\N	\N	\N	\N	2026-12-14 21:11:37.188073	\N	USER
c76f21db-e43b-4f23-bd0a-cb5ebb158ca4	atulsir9931@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$L3OY5HpO24Pk2mBHueeIDtA3Rcc3P8ZvfX+E4Bl7rbg$ndJcBwm6MU0X0JruOysUKU4rq0fmnh1uTf65h94HOGQ	\N	\N	2026-12-15 01:54:10.119	\N	\N	\N	\N	\N	\N	2026-12-15 01:54:10.274789	\N	USER
89f6eb21-9dce-4a19-a33a-c3105c82010a	gk3689@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$omQrHSj7x2GP4lCLHWWVwk97ZjBdOzFYgbXr4uEkQzs$jGOvKbJTitM6HEB8O2ejShSKQYwF+UakDrqyw8as8b4	\N	\N	2026-12-15 02:36:41.757	\N	\N	\N	\N	\N	\N	2026-12-15 02:36:41.906427	\N	USER
1bd2cde6-2860-412f-b741-1362c75f94d6	imvishal325@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$ZOwLOEGXWF2m6Q1tF+ofVfqt4VfprXGdUz32dB403h0$05cJx82BmSGdbc+JxqMLzhgkHUaSJilI/bx8mWEyYWA	\N	\N	2026-12-15 05:47:30.915	\N	\N	\N	\N	\N	\N	2026-12-15 05:47:31.071438	\N	USER
68c62aff-2362-4264-8a85-2794248fd1cd	nitink0503@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$C4vhBD1qnXSp8bRMsDv9q0tK/mf0z1PeG0KrDPUkuBY$EhTyIJL8xg5Mgf78Ckf6KGTP8LKAqTwV6xoAg1W9PnA	\N	\N	2026-12-15 06:14:52.083	\N	\N	\N	\N	\N	\N	2026-12-15 06:14:52.235435	\N	USER
09e43584-d333-4ee8-833a-6e61efe4a5c6	gurukulcoachingcentrepatna@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$j4WkO/4WIdgCQmxl5cFlfnCUCwRlN7/0bCENwUk2CM0$wPeU7XAbR0ggN08e+KnEFF3nKfYbkPxwHaKWaeKIhf4	\N	\N	2026-12-15 08:42:56.081	\N	\N	\N	\N	\N	\N	2026-12-15 08:42:56.230764	\N	USER
e974dc51-83bd-416e-b926-641750cd28a6	temp@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$cVRboJJMYKe4822yseZZNSPYIALghWt39+DLzvlY220$pfXHPJdL4o5/sKxV36jU2OO6VdnEgoJ1mRmlBUSSs8k	\N	\N	2026-12-15 09:49:20.925	\N	\N	\N	\N	\N	\N	2026-12-15 09:49:21.081037	\N	USER
f3f85bb8-d23e-4464-a4ee-2f4f3c2e3970	sdmp3660@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$2OUlflTe6JBGHXSzDz8hl4hI5JKMsPM9uw2UL/Y93AI$U7Kke6vpoLcd+aMtfVvDbbI2gO7yw9bbqp7w74gpLFc	\N	\N	2026-12-15 09:58:33.898	\N	\N	\N	\N	\N	\N	2026-12-15 09:58:34.048949	\N	USER
7d922e15-8dc9-4560-bacc-f098aea357a5	gauti198@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$3Ug943HdNvS0ppv8yU+LAbun7wf3TBTm3JgixO71S/Q$x9rbU3iYrdptbX22vJQ4SysUV3PXSlQttZ9pZYGOlWw	\N	\N	2026-12-15 10:24:25.381	\N	\N	\N	\N	\N	\N	2026-12-15 10:24:25.547771	\N	USER
45661579-bab0-4c64-ada5-ac4e6af45b93	gauti189@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$BabO0289lha51zbf62LBMwFBwkBzCuihv8U2BhTXaxE$dVi7ZKmYehIjQAVP6Nu9UZZU1A6nKnt8qFiR2fXfP68	\N	\N	2026-12-15 10:41:58.77	\N	\N	\N	\N	\N	\N	2026-12-15 10:41:58.922174	\N	USER
8bf93129-59f6-4668-a76a-65c9451670d9	gkm20777@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$0NYjhPdkBPex0u3Z6gUj1OMM9/uXPTF/TBIO7O31ImU$k40OV7VcGo/EAdIXKtiMHWqd0mOVL8I3FpgT58PFVeA	\N	\N	2026-12-15 11:14:01.303	\N	\N	\N	\N	\N	\N	2026-12-15 11:14:01.450008	\N	USER
3b7dd41e-f2a9-4e80-8e35-18dd3e52831d	nitinkr.edu@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$nC4GcIlXdq7PmHmIDLSals1QfH9dhqjF+TBs+xxDvdM$NYG0/XOPfwYEibEL2d5LuLj22B3rTwv1R1a52pmF/w0	\N	\N	2026-12-15 11:23:02.651	\N	\N	\N	\N	\N	\N	2026-12-15 11:23:02.807193	\N	USER
adbc73c5-45bb-4531-91a9-8c6848b2d472	nurul2003@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$4PgL2wwsm8AvwxXlpaPpe13BSDAnKF/ay2iwWxUvAiM$NFG3qJr6HzoSmxiJn1VafhfOI73M3iSe4gVeG2kQb9Q	\N	\N	2026-12-18 11:49:35.012	\N	\N	\N	\N	\N	\N	2026-12-18 11:49:35.17969	\N	USER
b0746057-6ab1-41a6-9481-d424a3f994e0	nurirf@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$GOMrQLTKQ00/xbAQ0w+fJhcvIaqrnOJWiWHnPy5KMQU$8O+aAOh8f5C/rLYbFJRd+CPFDtOxOs6dl9OA96EEIJc	\N	\N	2026-12-26 01:13:09.185	\N	\N	\N	\N	\N	\N	2026-12-26 01:13:09.3609	\N	USER
ea6b6915-1c52-433a-bf4a-e6515a0a0555	gurirf@gmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$GVaaQIRmu2JgGnDw3o+6sFaIRfglfwrlaLGrfcF/t8c$kk+JPoUo2JMFyOeWzBW6s3N8M4av64wQIq3Ovbfp6pM	\N	\N	2026-12-26 01:18:12.657	\N	\N	\N	\N	\N	\N	2026-12-26 01:18:12.82126	\N	USER
4aee5075-464b-4837-b7a5-e4e367c54812	aamir123@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$Rw7wfObD0NKWqNBXCXDbLXNfgljOBxlFbJxwPmfFdm8$oKkVSix5HZ04CbNwieVMWT/pymX5df/823e9GZiaDQ8	\N	\N	2026-12-26 13:19:45.446	\N	\N	\N	\N	\N	\N	2026-12-26 13:19:45.609839	\N	USER
af44c98a-c810-42ad-a7c3-a2cb49e7c79c	aamir1122@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$ykdKBrRSerNuUdkkSr/KMGu185MR0q0oQYxZwLMtg0w$USdH3a3PtWipTYSzek43M7qcVQdlRL9lC2hvairqMes	\N	\N	2026-12-26 13:20:18.283	\N	\N	\N	\N	\N	\N	2026-12-26 13:20:18.433505	\N	USER
f95d1011-04c7-41f1-93e0-322caa81bd07	aamir1234@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$74Ak6whmEMy/GAhUO8gIK3cSP83fUvHD8Iqpol+24Ik$v9t+PQkDN1c28Ui+MNXeoH0kE+DSmiDoHb/jP7yddHk	\N	\N	2026-12-28 10:06:13.054	\N	\N	\N	\N	\N	\N	2026-12-28 10:06:13.202516	\N	USER
d39e3a02-f039-481a-b08f-400ab222e335	gurukulcc07@gmail.com	\N	t	f	$argon2id$v=19$m=65536,t=2,p=1$zAOaG7q3ZT/UUnbSNJi1Dzgn/+w3p9PzxMRF3yKJbOI$mq/48MaXnGXXIlO77mQq4nP0st4kLigivvMplP+nhC4	\N	\N	2026-12-28 13:51:17.078	\N	\N	\N	\N	\N	\N	2026-12-28 13:51:17.253086	\N	SUPER_ADMIN
75f70715-ff46-4ed2-8fb6-9f2cf9bf53b0	hello1@example.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$dFeljYTyn+9xhqriab6ue01UkbAAWHdvbBSw7U2IKtI$cyioKc95F06Mim2yfFKuO4InmOYMw8VpS7NIbhYrR5s	\N	\N	2026-12-29 16:56:23.971	\N	\N	\N	\N	\N	\N	2026-12-29 16:56:24.127581	\N	USER
411c5383-38dc-4c61-aebc-c400eaf7629a	aamir845@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$7EbkoAcv1TIkWWeJBxR0i0TGj+h/2Gq86HUkpD9a6mE$ZyG9KKisRnyUXipuF3i1JEJZBQS1NmWH1fMtuT/cw1o	2026-12-29 11:56:08.013	\N	2026-12-13 11:12:44.947	\N	\N	\N	\N	\N	\N	2026-12-13 11:12:45.104463	\N	USER
7c1cb352-90c3-4d93-93b1-552f48e37090	aamir90@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$Cebyn33kSB0uY5ZV8QMeCwhtXFyJKT+oLjFKhNnc5qA$ff7HehDBO8l/l0Agu/2UsEUIddCTO0P2BtzrBhpXjiA	\N	\N	2026-12-29 13:01:54.603	\N	\N	\N	\N	\N	\N	2026-12-29 13:01:54.755997	\N	USER
14937336-c451-4d19-bc1b-4cc844da3b3a	aamir9090@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$W5SByX+DAXauzvEmkjeKAzoDdyVbeMvuSpK54xGHLPg$AcV7Gilku+y16LK7FyybAPUD7SBvZr3U0qUWBLfhXLY	\N	\N	2026-12-29 13:16:29.927	\N	\N	\N	\N	\N	\N	2026-12-29 13:16:30.085221	\N	USER
f2f38cb8-5ac3-42cb-9f47-4372dc07c40e	aamir8456@yopmail.com	\N	t	f	$argon2id$v=19$m=65536,t=2,p=1$UP5smd1sQUS62Wz8NrBa0D3leOk/eFnl5EkANpEYjmc$F1dNPwXgtPogZi12Yz0JihRlOxPzik9WCkbf1uIDKMA	\N	\N	2026-12-29 13:18:10.398	\N	2026-12-29 13:39:41.692	\N	2026-12-29 13:39:41.692	\N	\N	2026-12-29 13:18:10.554391	\N	USER
4192cf8f-e412-4f4f-a5d7-4f6640a4ff78	aamir786@yopmail.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$521rtMgtIz1jdv9Fs8YEjFeyTMMXHo3e+kKAZaJroYU$JgFULs0bKYJWZeIBCSMDS5/1RHr1Q/vqgioFB4Wk6os	\N	\N	2026-12-29 17:44:08.199	\N	\N	\N	\N	\N	\N	2026-12-29 17:44:08.345032	\N	USER
a56b0e59-55fa-4dd6-9de2-9d2cbb3dc2cb	irfannurul2003@gmail.com	\N	t	f	$argon2id$v=19$m=65536,t=2,p=1$ySg0rOA6us8OEY0IIdmjGIH2YxYQNHrYn0nNsgDOweI$WMRbGVVDKdzmqHG2+C0wJKqvGWL7uPXv1eZZtk6OcaQ	\N	\N	2026-12-16 11:53:59.322	\N	2026-12-29 21:51:41.839	\N	2026-12-29 21:51:41.839	\N	\N	2026-12-16 11:53:59.482494	\N	USER
6f9ec8ac-2f1f-47b1-b9bf-efead84be066	mewilek432@obcma.com	\N	f	f	$argon2id$v=19$m=65536,t=2,p=1$ozfTljKIO4K/kFv362pjthk3POOISPWnVad+U8311vc$Q2+EsZSChW54qSlsZ4a+376mmTkIHjrQ5xKjG+yxleo	\N	\N	2026-12-29 22:36:25.034	\N	\N	\N	\N	\N	\N	2026-12-29 22:36:25.182816	\N	USER
\.


--
-- Data for Name: batch_courses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.batch_courses (id, batch_id, course_id, display_order, updated_at, created_at, deleted_at) FROM stdin;
b55dba2b-c702-4a7c-9d53-fb6e90a6d66d	1d11d09d-2f3a-49ed-af53-618a7bb12dfc	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	1	\N	2026-12-27 19:08:07.972048	\N
e424f07a-f017-41a4-abdf-5d17c9dfa90a	64fc3b68-7d23-4bcb-9cb8-63161fa83b19	cf411a34-ba0a-45f2-999a-a1a505556722	1	\N	2026-12-27 20:47:53.151783	\N
\.


--
-- Data for Name: batches; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.batches (id, name, code, description, start_date, end_date, status, is_active, updated_at, created_at, deleted_at) FROM stdin;
1d11d09d-2f3a-49ed-af53-618a7bb12dfc	Class 7 CBSE Morning Batch 2027	CLASS7-CBSE-2027	A complete Class 7 CBSE learning batch covering Mathematics, Science, English, Hindi and Social Science. Students will receive live interactive classes, recorded lectures, study materials, assignments, weekly tests and expert faculty guidance.	2027-01-04 00:00:00	2027-12-31 23:59:59	DRAFT	t	\N	2026-12-27 19:06:31.432238	\N
64fc3b68-7d23-4bcb-9cb8-63161fa83b19	Class 6 CBSE 2026-27 Batch	CLASS6-CBSE-2026	Complete CBSE Class 6 learning batch covering Mathematics, Science, English, Hindi and Social Science. Includes live classes, recorded video lectures, study materials, assignments, weekly tests, monthly mock tests and doubt clearing sessions.	2026-12-28 00:00:00	2027-12-28 23:59:59	DRAFT	t	\N	2026-12-27 20:47:05.731887	\N
\.


--
-- Data for Name: coupons; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.coupons (id, code, course_id, description, discount_type, discount_value, max_discount_paise, min_order_amount_paise, max_uses, used_count, is_public, is_active, starts_at, expires_at, updated_at, created_at, deleted_at) FROM stdin;
a5169764-2adb-4b93-bcca-f06569356e75	CLASS7SAVE20	\N	Get 20% OFF on the Class 7 Complete Learning Program. Special discount on Mathematics, Science, English, Hindi and Social Science courses.	PERCENTAGE	20	50000	99900	100	0	t	t	2026-12-28 00:00:00	2027-01-31 23:59:59	\N	2026-12-27 19:05:38.387036	\N
082c05c1-082b-470b-83ad-b69fd4472517	CLASS6SAVE10	\N	Get 10% discount on Class 6 Complete Learning Program.	PERCENTAGE	10	30000	99900	500	0	t	t	2026-12-28 00:00:00	2027-12-28 23:59:59	\N	2026-12-27 20:46:22.743305	\N
103daf9a-6b5d-4b83-9430-66859edde759	CLASS6SAVE15	cf411a34-ba0a-45f2-999a-a1a505556722	Get 15% discount on Class 6 Complete Learning Program.	PERCENTAGE	15	50000	99900	300	0	t	t	2026-12-28 00:00:00	2027-12-28 23:59:59	\N	2026-12-27 20:49:35.346956	\N
\.


--
-- Data for Name: course_enrollments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_enrollments (id, user_id, course_id, payment_order_id, medium, status, enrolled_at, valid_from, valid_until, completed_lectures_count, total_lectures_count, progress_percent, last_watched_lesson_id, last_watched_at, updated_at, created_at, deleted_at, batch_id) FROM stdin;
95d91d65-0733-43c2-9ac7-2ea9a7e33bac	3b663d3b-be60-446e-bcac-099c021ebe37	cf411a34-ba0a-45f2-999a-a1a505556722	5ebe6185-fb74-42c3-93d3-52c15ba6a51d	English	ACTIVE	2026-12-29 22:15:24.128	2026-12-29 22:15:24.128	2027-12-28 23:59:59	0	1	0	\N	\N	\N	2026-12-29 22:15:22.14508	\N	\N
aab77238-2b22-4f63-af95-68faacf82f9a	627cd1d8-23ac-4162-9536-9d3039c58c5b	cf411a34-ba0a-45f2-999a-a1a505556722	3c1e5100-ef4d-44c7-b693-3ea50005a19f	English	ACTIVE	2026-12-29 22:38:34.553	2026-12-29 22:38:34.553	2027-12-28 23:59:59	0	1	0	\N	\N	\N	2026-12-29 22:38:33.000033	\N	\N
78400d3b-8698-4764-b23a-730b1d4bd699	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	4732c591-f0c9-4831-8358-505f216b9ec3	English	ACTIVE	2026-12-30 16:33:02.713	2026-12-30 16:33:02.713	2027-12-28 23:59:59	0	1	0	\N	\N	\N	2026-12-30 16:33:01.165874	\N	\N
ca2dfdec-f8fd-45ce-9603-edfd149fc326	892c1594-7ed6-4d6d-93a9-5a6cc7896226	cf411a34-ba0a-45f2-999a-a1a505556722	416be86e-ce14-468b-918b-e201a5e45df0	English	ACTIVE	2026-12-30 17:38:50.365	2026-12-30 17:38:50.365	2027-12-28 23:59:59	0	1	0	\N	\N	\N	2026-12-30 17:38:48.841605	\N	\N
\.


--
-- Data for Name: course_faculties; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_faculties (id, course_id, faculty_id, role, display_order, updated_at, created_at, deleted_at) FROM stdin;
6652ef46-84ad-491a-bd9b-a134a57702ab	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	0cfa3e1d-2e44-4821-8c79-02598a48390f	Lead Mathematics Faculty	1	\N	2026-12-27 19:03:57.402022	\N
e6a8d942-d1e5-4cf0-9fe8-3c9d9dc90653	cf411a34-ba0a-45f2-999a-a1a505556722	2653b2dd-c6c1-4eac-a980-5a31ca320f0b	Subject Teacher	1	\N	2026-12-27 20:42:42.786851	\N
\.


--
-- Data for Name: course_lessons; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_lessons (id, course_id, subject_id, section_id, faculty_id, lecture_number, title, description, lesson_type, video_url, thumbnail_url, duration_sec, slide_pdf_url, slide_pdf_title, slide_pdf_pages, slide_pdf_size_bytes, is_free_preview, published_at, display_order, updated_at, created_at, deleted_at) FROM stdin;
a69f89a3-6d8c-4157-9ff6-1d6afefe8ab2	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	9ff176c6-503a-4e31-80ca-6f90468729fc	b2a7390b-00a9-4332-a290-3e88f44dbba4	\N	1	Introduction to Integers	In this lecture, students will learn the basics of integers, including positive integers, negative integers and zero. Understand the representation of integers on a number line, comparison of integers, real-life applications and basic mathematical operations through simple examples and exercises.	VIDEO	https://www.youtube.com/watch?v=placeholder	https://placehold.co/600x400/2563eb/ffffff?text=Introduction+to+Integers	1800		Introduction to Integers - Study Notes	0	0	t	2026-12-27 18:54:08.334	1	\N	2026-12-27 18:54:08.542075	\N
8dc59b1e-2691-473b-b113-2444bdf88846	cf411a34-ba0a-45f2-999a-a1a505556722	f98933d9-c196-4083-b5df-ad8f42f2e1d7	75646829-df79-4317-a4a4-3fd8ea94f272	\N	1	Introduction to the Wonderful World of Science	Learn what science is, why science is important in our daily lives, how scientists observe the world, ask questions, investigate problems and discover new things. Understand scientific thinking through interesting real-life examples.	VIDEO	https://example.com/videos/class-6-science-chapter-1-lecture-1.mp4	https://placehold.co/600x400/16a34a/ffffff?text=Introduction+to+Science	900		Introduction to Science - Study Notes	0	0	t	2026-12-27 20:36:58.63	1	\N	2026-12-27 20:36:58.812021	\N
\.


--
-- Data for Name: course_materials; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_materials (id, course_id, subject_id, section_id, lesson_id, title, category, scope, file_url, page_count, file_size_bytes, is_free_preview, display_order, updated_at, created_at, deleted_at) FROM stdin;
dba0fcb3-acc9-4e4f-af81-b6d8014f21d9	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	\N	\N	\N	Class 7 Mathematics - Integers Complete Study Notes	Mathematics	BATCH	https://example.com/study-materials/class-7-mathematics-integers.pdf	25	2048000	t	1	\N	2026-12-27 19:01:39.987235	\N
8d335d45-0e89-4fad-a447-86c0e85fc4d9	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	9ff176c6-503a-4e31-80ca-6f90468729fc	b2a7390b-00a9-4332-a290-3e88f44dbba4	a69f89a3-6d8c-4157-9ff6-1d6afefe8ab2	Class 7 Mathematics - Integers Complete Study Notes	Mathematics	BATCH	https://example.com/study-materials/class-7-mathematics-integers.pdf	25	2048000	t	1	2026-12-27 20:02:25.316	2026-12-27 19:33:57.211368	\N
ca968988-7f3b-4e63-abda-2e71ac609cda	cf411a34-ba0a-45f2-999a-a1a505556722	f98933d9-c196-4083-b5df-ad8f42f2e1d7	75646829-df79-4317-a4a4-3fd8ea94f272	8dc59b1e-2691-473b-b113-2444bdf88846	The Wonderful World of Science - Complete Study Notes	PDF_NOTES	BATCH	https://example.com/study-materials/class-6/science/chapter-1-notes.pdf	15	2048000	t	1	\N	2026-12-27 20:39:35.796911	\N
\.


--
-- Data for Name: course_sections; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_sections (id, course_id, subject_id, chapter_number, title, description, category, is_locked, is_free_preview, display_order, updated_at, created_at, deleted_at) FROM stdin;
b2a7390b-00a9-4332-a290-3e88f44dbba4	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	9ff176c6-503a-4e31-80ca-6f90468729fc	1	Integers	Learn about positive and negative integers, representation of integers on a number line, comparison of integers, addition, subtraction, multiplication and division of integers with examples and practice exercises.	Mathematics	f	t	1	\N	2026-12-27 18:53:02.172082	\N
75646829-df79-4317-a4a4-3fd8ea94f272	cf411a34-ba0a-45f2-999a-a1a505556722	f98933d9-c196-4083-b5df-ad8f42f2e1d7	1	The Wonderful World of Science	Discover the fascinating world of science and understand how science helps us explore nature, ask questions, observe things, conduct experiments and find answers. Learn the basics of scientific thinking through everyday examples and activities.	Science	f	t	1	\N	2026-12-27 20:35:56.597192	\N
\.


--
-- Data for Name: course_subjects; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_subjects (id, course_id, faculty_id, title, slug, description, icon_url, color_hex, display_order, updated_at, created_at, deleted_at) FROM stdin;
9ff176c6-503a-4e31-80ca-6f90468729fc	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	\N	Mathematics	mathematics	Learn numbers, algebra, geometry, fractions, decimals, equations and practical mathematical concepts through easy lessons, examples and exercises for Class 7 students.	https://cdn-icons-png.flaticon.com/512/2103/2103633.png	#2563EB	1	\N	2026-12-27 18:51:45.072251	\N
f98933d9-c196-4083-b5df-ad8f42f2e1d7	cf411a34-ba0a-45f2-999a-a1a505556722	\N	Science	science	Explore the wonderful world of science through living organisms, materials, magnets, measurement, motion, temperature, water, separation methods, nature and space. Develop scientific thinking through practical examples, experiments and activities.	https://cdn-icons-png.flaticon.com/512/2942/2942789.png	#16A34A	1	\N	2026-12-27 20:35:05.731947	\N
\.


--
-- Data for Name: course_timetables; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.course_timetables (id, course_id, subject_id, faculty_id, title, day_of_week, session_date, start_time, end_time, session_type, meeting_url, display_order, updated_at, created_at, deleted_at) FROM stdin;
32aa4fc8-5385-433e-8a91-f9cd03ee60ba	93c7009d-6f05-4966-afd3-e3c4abe5e7f3	9ff176c6-503a-4e31-80ca-6f90468729fc	0cfa3e1d-2e44-4821-8c79-02598a48390f	Class 7 Mathematics - Integers Live Class	Monday	2027-01-04 00:00:00	10:00	11:00	LIVE	https://meet.google.com/abc-defg-hij	1	\N	2026-12-27 19:04:56.087194	\N
0b9391a1-a445-4042-8478-8bb4339a8e48	cf411a34-ba0a-45f2-999a-a1a505556722	f98933d9-c196-4083-b5df-ad8f42f2e1d7	2653b2dd-c6c1-4eac-a980-5a31ca320f0b	Class 6 Science - Weekly Live Class	MONDAY	\N	17:00	18:00	LIVE_CLASS	https://meet.google.com/your-meeting-link	1	\N	2026-12-27 20:45:33.172013	\N
\.


--
-- Data for Name: courses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.courses (id, slug, title, subtitle, description, thumbnail_url, banner_url, category, class_level, board, language, mediums, inclusions, syllabus, original_price_paise, price_paise, currency, is_free, validity_days, valid_until, start_date, end_date, is_popular, status, total_lectures_count, total_duration_sec, rating, enrolled_count, metadata, updated_at, created_at, deleted_at) FROM stdin;
93c7009d-6f05-4966-afd3-e3c4abe5e7f3	class-7-complete-course	Class 7 Complete Learning Program	Complete Study Program for Class 7 Students	A comprehensive learning program for Class 7 students covering Mathematics, Science, English, Hindi and Social Science. This course provides detailed chapter-wise lessons, easy explanations, study notes, practice questions, assignments, mock tests and exam preparation materials. Designed to strengthen conceptual understanding and improve academic performance.	https://placehold.co/600x400/7c3aed/ffffff?text=Class+7+Course	https://placehold.co/1200x400/5b21b6/ffffff?text=Class+7+Complete+Course	School Education	Class 7	CBSE	English	["English", "Hindi"]	["Complete Mathematics Course", "Complete Science Course", "Complete English Course", "Complete Hindi Course", "Complete Social Science Course", "Chapter-wise Video Lessons", "Detailed Study Notes", "Downloadable PDF Materials", "Practice Questions", "Chapter-wise Assignments", "Weekly Tests", "Monthly Mock Tests", "Sample Question Papers", "Previous Year Question Papers", "Exam Preparation Materials", "Doubt Clearing Support", "Progress Tracking", "Revision Classes", "Important Questions", "Certificate of Completion"]	[{"title": "Mathematics", "topics": ["Integers", "Fractions and Decimals", "Data Handling", "Simple Equations", "Lines and Angles", "The Triangle and Its Properties", "Comparing Quantities", "Rational Numbers", "Perimeter and Area", "Algebraic Expressions", "Exponents and Powers", "Symmetry", "Visualising Solid Shapes", "Practical Geometry", "Patterns and Sequences"], "description": "Develop mathematical skills through numbers, algebra, geometry, measurements and practical problem-solving."}, {"title": "Science", "topics": ["Nutrition in Plants", "Nutrition in Animals", "Heat", "Acids, Bases and Salts", "Physical and Chemical Changes", "Respiration in Organisms", "Transportation in Animals and Plants", "Reproduction in Plants", "Motion and Time", "Electric Current and Its Effects", "Light", "Forests: Our Lifeline", "Wastewater Story", "Weather, Climate and Adaptations", "Soil", "Water: A Precious Resource", "Winds, Storms and Cyclones"], "description": "Explore scientific principles, living organisms, natural resources, physical processes and environmental science."}, {"title": "English", "topics": ["Reading Comprehension", "Nouns and Their Types", "Pronouns", "Verbs and Helping Verbs", "Adjectives", "Adverbs", "Tenses", "Active and Passive Voice", "Direct and Indirect Speech", "Prepositions", "Conjunctions", "Articles and Determiners", "Subject-Verb Agreement", "Sentence Structure", "Vocabulary Development", "Idioms and Phrases", "Letter Writing", "Application Writing", "Paragraph Writing", "Essay Writing", "Story Writing", "English Literature", "Poetry and Prose"], "description": "Improve English communication, grammar, vocabulary, reading comprehension and creative writing skills."}, {"title": "Hindi", "topics": ["Reading Comprehension", "Hindi Grammar", "Sangya (Nouns)", "Sarvanam (Pronouns)", "Visheshan (Adjectives)", "Kriya (Verbs)", "Kaal (Tenses)", "Ling (Gender)", "Vachan (Number)", "Karaka (Cases)", "Sandhi (Word Combinations)", "Samas (Compound Words)", "Paryayvachi Shabd (Synonyms)", "Vilom Shabd (Antonyms)", "Anekarthi Shabd (Multiple Meaning Words)", "Muhavare and Lokoktiyan (Idioms and Proverbs)", "Letter Writing", "Application Writing", "Paragraph Writing", "Essay Writing", "Story Writing", "Hindi Literature", "Poetry and Prose"], "description": "Develop Hindi grammar, literature, reading comprehension and creative writing skills."}, {"title": "Social Science", "topics": ["Medieval Indian History", "New Kings and Kingdoms", "The Delhi Sultanate", "The Mughal Empire", "Rulers and Buildings", "Towns, Traders and Craftspersons", "Tribes, Nomads and Settled Communities", "Devotional Paths to the Divine", "The Making of Regional Cultures", "Eighteenth-Century Political Formations", "Environment and Its Components", "Inside Our Earth", "Our Changing Earth", "Air", "Water", "Natural Vegetation and Wildlife", "Human Environment and Settlement", "Transport and Communication", "Life in the Tropical and Subtropical Regions", "Life in the Deserts", "Equality in Indian Democracy", "Role of Government in Health", "How the State Government Works", "Growing Up as Boys and Girls", "Women Change the World", "Understanding Media", "Markets Around Us", "A Shirt in the Market"], "description": "Understand Indian history, geography, environment, political systems, democracy and society."}]	349900	179900	INR	f	365	2027-12-28 23:59:59	2026-12-28 00:00:00	2027-12-28 23:59:59	t	DRAFT	1	1800	4.8	980	\N	2026-12-27 18:54:09.643	2026-12-27 18:46:39.142103	\N
cf411a34-ba0a-45f2-999a-a1a505556722	class-6-complete-course	Class 6 Complete Learning Program	Learn All Subjects with Expert Guidance	A complete learning program for Class 6 students designed to build strong academic foundations. This course covers Mathematics, Science, English, Hindi and Social Science with detailed lessons, chapter-wise explanations, practice exercises, revision notes, assignments and mock tests. Suitable for students studying in English and Hindi medium.	https://placehold.co/600x400/2563eb/ffffff?text=Class+6+Course	https://placehold.co/1200x400/1e40af/ffffff?text=Class+6+Complete+Course	School Education	Class 6	CBSE	English	["English", "Hindi"]	["Complete Mathematics Course", "Complete Science Course", "Complete English Course", "Complete Hindi Course", "Complete Social Science Course", "Chapter-wise Video Lessons", "Detailed Study Notes", "Downloadable PDF Materials", "Practice Questions", "Chapter-wise Assignments", "Weekly Tests", "Monthly Mock Tests", "Previous Year Question Papers", "Sample Question Papers", "Exam Preparation Materials", "Doubt Clearing Support", "Progress Tracking", "Revision Classes", "Certificate of Completion"]	[{"title": "Mathematics", "topics": ["Patterns in Mathematics", "Number Play", "Number Play with Large Numbers", "Basic Geometrical Ideas", "Understanding Elementary Shapes", "Integers", "Fractions", "Decimals", "Data Handling", "Mensuration", "Introduction to Algebra", "Ratio and Proportion", "Symmetry", "Practical Geometry"], "description": "Build strong mathematical foundations through numbers, geometry, arithmetic and problem-solving."}, {"title": "Science", "topics": ["The Wonderful World of Science", "Diversity in the Living World", "Mindful Eating: A Path to a Healthy Body", "Exploring Magnets", "Measurement of Length and Motion", "Materials Around Us", "Temperature and Its Measurement", "A Journey Through States of Water", "Methods of Separation in Everyday Life", "Living Creatures: Exploring Their Characteristics", "Nature's Treasures", "Beyond Earth"], "description": "Explore the natural world and understand scientific concepts through practical examples and activities."}, {"title": "English", "topics": ["Reading Comprehension", "Nouns", "Pronouns", "Verbs", "Adjectives", "Adverbs", "Tenses", "Prepositions", "Conjunctions", "Articles", "Sentence Formation", "Vocabulary Development", "Punctuation", "Letter Writing", "Paragraph Writing", "Story Writing", "English Literature", "Poetry and Prose"], "description": "Improve English language skills through grammar, literature, reading, writing and communication."}, {"title": "Hindi", "topics": ["Reading Comprehension", "Hindi Grammar", "Nouns", "Pronouns", "Adjectives", "Verbs", "Tenses", "Gender", "Singular and Plural", "Synonyms", "Antonyms", "Idioms and Phrases", "Letter Writing", "Paragraph Writing", "Story Writing", "Hindi Literature", "Poetry and Prose"], "description": "Develop Hindi language understanding, grammar, reading, writing and literature skills."}, {"title": "Social Science", "topics": ["Introduction to History", "Understanding the Past", "Early Humans and Civilizations", "Ancient Indian History", "Early Kingdoms", "The Earth and Solar System", "Globe and Maps", "Latitudes and Longitudes", "Continents and Oceans", "Major Landforms", "Climate and Environment", "Understanding Diversity", "Government and Democracy", "Local Government", "Rural Administration", "Urban Administration"], "description": "Understand history, geography, civics, society, culture and the environment."}]	299900	149900	INR	f	365	2027-12-28 23:59:59	2026-12-28 00:00:00	2027-12-28 23:59:59	t	PUBLISHED	1	900	4.8	1254	\N	2026-12-30 17:38:50.365	2026-12-27 18:44:30.972194	\N
\.


--
-- Data for Name: faculties; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.faculties (id, name, title, bio, avatar_url, qualification, experience_years, subjects, updated_at, created_at, deleted_at) FROM stdin;
0cfa3e1d-2e44-4821-8c79-02598a48390f	Rahul Sharma	Senior Mathematics Faculty	An experienced and dedicated Mathematics educator specializing in middle school education. Passionate about making complex mathematical concepts easy through practical examples, interactive teaching methods and problem-solving techniques. Helps students build strong foundations and achieve academic excellence.	https://randomuser.me/api/portraits/men/32.jpg	M.Sc. Mathematics, B.Ed.	8	["Mathematics", "Science", "Algebra", "Geometry", "Arithmetic"]	\N	2026-12-27 19:02:24.707083	\N
2653b2dd-c6c1-4eac-a980-5a31ca320f0b	Dr. Nitin Kumar	Senior Science Educator	An experienced Science educator dedicated to making science easy and interesting for Class 6 students through practical examples, interactive lessons, experiments and concept-based teaching.	https://placehold.co/400x400/16a34a/ffffff?text=Science+Teacher	M.Sc. in Physics, B.Ed.	8	["Science"]	\N	2026-12-27 20:41:41.281872	\N
\.


--
-- Data for Name: lesson_progress; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.lesson_progress (id, user_id, enrollment_id, course_id, subject_id, section_id, lesson_id, current_time_sec, duration_sec, watched_percent, is_completed, completed_at, last_watched_at, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: material_completions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.material_completions (id, user_id, enrollment_id, material_id, is_completed, completed_at, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: one_time_tokens; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.one_time_tokens (id, token_id, token_type, expires_at, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: payment_orders; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payment_orders (id, order_number, user_id, course_id, coupon_id, coupon_code, medium, payment_method, provider, provider_order_id, provider_payment_id, provider_signature, currency, base_amount_paise, course_discount_paise, coupon_discount_paise, final_amount_paise, expected_total_amount_paise, status, receipt_number, failure_reason, paid_at, gateway_response, metadata, updated_at, created_at, deleted_at) FROM stdin;
c75fae82-af0c-4c5c-8ad8-2538161d90ea	ORD-20261229-2CD2588255F9C0EF	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261229-2CD2588255F9C0EF	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261229-2CD2588255F9C0EF", "created_at": "2026-12-30T00:58:30+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261229-2CD2588255F9C0EF", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-2CD2588255F9C0EF", "payment_method": "upi_gpay"}, "cf_order_id": "1491520130173845504", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T00:58:30+05:30", "payment_session_id": "session_uVnRzlxXbIS01peL8j2IHVZWDYQ1Kf3U4zfl-2RvSI6pX5Fy-X-_Sk7VlAXqKFtdKXG9yEgLuzwSgHHtH_FrOtcgTPjCUsFK-X0TI3CYK_TkRVEo2HEnMg7AFGjOHQpaymentpayment"}	\N	2026-12-29 19:28:30.16	2026-12-29 19:28:29.65473	\N
594452f8-3415-4302-ad58-fec4a838155e	ORD-20261229-6790FE44B3BED8A8	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261229-6790FE44B3BED8A8	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261229-6790FE44B3BED8A8", "created_at": "2026-12-30T01:08:10+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261229-6790FE44B3BED8A8", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-6790FE44B3BED8A8", "payment_method": "upi_gpay"}, "cf_order_id": "1491522562482695680", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T01:08:10+05:30", "payment_session_id": "session_MASap_2kHsKzcFy5Wh_ia9m_EBzNmGDvhXksGJJfC2vmLX_6Gm6L41fyLayPESORv_550g79hvtHJgI-XCLrNCkRDsOi6zbrx7yNZUspG9YR6ZjoED5pQOR3IUzLRApaymentpayment"}	\N	2026-12-29 19:38:10.123	2026-12-29 19:38:09.585608	\N
3decd266-3a2c-427e-b3ef-3bd6e025445b	ORD-20261229-895E50844DF53A3F	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261229-895E50844DF53A3F	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261229-895E50844DF53A3F", "created_at": "2026-12-30T02:16:26+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261229-895E50844DF53A3F", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-895E50844DF53A3F", "payment_method": "upi_gpay"}, "cf_order_id": "1491539743347523584", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T02:16:26+05:30", "payment_session_id": "session_HEMxltMMpX94M75kVPr3Ud9sC8ltMeSjkzZiZilWxaSivEPcUf4Mjf6GrOxDv-hz8dWu_j-JUk_pFjygqf35J9x_20Do1a03eAjyjHOjwpvLrb7FnucMO3YxbCaoQgpaymentpayment"}	\N	2026-12-29 20:46:26.298	2026-12-29 20:46:25.793722	\N
4426b8e9-aada-4b39-886e-a3fd8d5ed27c	ORD-20261229-75F1A42601AF3D35	3b663d3b-be60-446e-bcac-099c021ebe37	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261229-75F1A42601AF3D35	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261229-75F1A42601AF3D35", "created_at": "2026-12-30T03:26:20+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261229-75F1A42601AF3D35", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "3b663d3b-be60-446e-bcac-099c021ebe37", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-75F1A42601AF3D35", "payment_method": "upi_gpay"}, "cf_order_id": "1491557331245395456", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "3b663d3bbe60446ebcac099c021ebe37", "customer_uid": null, "customer_name": "User-exqrtx", "customer_email": "irfannurul2003@gmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T03:26:20+05:30", "payment_session_id": "session_lUXwZ6pNejrFPbDn9m33jPxoIzT8qKAT7URvxheBRd_rePqt_GRcd9Da1QT6CNjhbCZLJGAylWW28lN7vkiyNutiFB6JeOnENKrwC4dgexeBvMnIx2b3KPAoekc-_wpaymentpayment"}	\N	2026-12-29 21:56:19.74	2026-12-29 21:56:18.607583	\N
e21aa1a5-233d-49d6-bdca-16a0d8d86e6e	ORD-20261229-3987C4BCF23E6F9B	3b663d3b-be60-446e-bcac-099c021ebe37	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261229-3987C4BCF23E6F9B	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261229-3987C4BCF23E6F9B", "created_at": "2026-12-30T03:35:32+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261229-3987C4BCF23E6F9B", "payment_methods": "cc,dc"}, "order_note": null, "order_tags": {"user_id": "3b663d3b-be60-446e-bcac-099c021ebe37", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-3987C4BCF23E6F9B", "payment_method": "card"}, "cf_order_id": "1491559649911172608", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "3b663d3bbe60446ebcac099c021ebe37", "customer_uid": null, "customer_name": "User-exqrtx", "customer_email": "irfannurul2003@gmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T03:35:32+05:30", "payment_session_id": "session_hOl-YFx1dTC1yXFT20ZNlhgnZvH32NoFyzeLMiKSCpBEwFC1wo5HkBxbgq-RM7D-KqRNjuY4Fnqn0ty7KQmnD5toj6_tcg_wGn0-qESycHyWMNildfrquqIZCoUxJQpaymentpayment"}	\N	2026-12-29 22:05:32.434	2026-12-29 22:05:31.572775	\N
5ebe6185-fb74-42c3-93d3-52c15ba6a51d	ORD-20261229-ABB2CF60D28812B3	3b663d3b-be60-446e-bcac-099c021ebe37	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261229-ABB2CF60D28812B3	1491562090070753300	\N	INR	299900	150000	0	149900	\N	SUCCESS	RCPT-20261229-0CD81F6F5E5B70A8	\N	2026-12-29 22:15:24.128	{"data": {"order": {"order_id": "ORD-20261229-ABB2CF60D28812B3", "order_tags": {"user_id": "3b663d3b-be60-446e-bcac-099c021ebe37", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-ABB2CF60D28812B3", "payment_method": "card"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-30T03:45:14+05:30", "cf_payment_id": 1491562090070753300, "payment_group": "debit_card", "bank_reference": "1491562090070753280", "payment_amount": 1499, "payment_method": {"card": {"channel": null, "card_type": "debit_card", "card_number": "XXXXXXXXXXXX1007", "card_country": "IN", "card_network": "visa", "card_sub_type": "R", "card_bank_name": "DCB BANK"}}, "payment_status": "SUCCESS", "payment_message": "Simulated response message", "payment_currency": "INR"}, "payment_offers": null, "customer_details": {"customer_id": "3b663d3bbe60446ebcac099c021ebe37", "customer_name": "User-exqrtx", "customer_email": "irfannurul2003@gmail.com", "customer_phone": "9999999999"}, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491561936982851584", "gateway_payment_id": "1491562090070753280", "gateway_settlement": "CASHFREE", "gateway_status_code": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_SUCCESS_WEBHOOK", "event_time": "2026-12-30T03:45:21+05:30"}	\N	2026-12-29 22:15:24.128	2026-12-29 22:14:36.860212	\N
3c1e5100-ef4d-44c7-b693-3ea50005a19f	ORD-20261229-2DF9F59DD4C004C3	627cd1d8-23ac-4162-9536-9d3039c58c5b	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261229-2DF9F59DD4C004C3	1491567916260999168	\N	INR	299900	150000	0	149900	\N	SUCCESS	RCPT-20261229-9F62CDA3F4BFB91D	\N	2026-12-29 22:38:34.553	{"data": {"order": {"order_id": "ORD-20261229-2DF9F59DD4C004C3", "order_note": null, "order_tags": {"user_id": "627cd1d8-23ac-4162-9536-9d3039c58c5b", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261229-2DF9F59DD4C004C3", "payment_method": "card"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-30T04:08:23+05:30", "cf_payment_id": "1491567916260999168", "payment_group": "debit_card", "bank_reference": "1491567916260999168", "payment_amount": 1499, "payment_method": {"card": {"channel": null, "card_type": "debit_card", "card_number": "XXXXXXXXXXXX1007", "card_country": "IN", "card_network": "visa", "card_sub_type": "R", "card_bank_name": "DCB BANK", "card_network_reference_id": null}}, "payment_status": "SUCCESS", "payment_message": "Simulated response message", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "627cd1d823ac416295369d3039c58c5b", "customer_name": "User-cfe4s5", "customer_email": "mewilek432@obcma.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491567790027632128", "gateway_payment_id": "1491567916260999168", "gateway_settlement": "CASHFREE", "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_SUCCESS_WEBHOOK", "event_time": "2026-12-30T04:08:32+05:30"}	\N	2026-12-29 22:38:34.553	2026-12-29 22:37:52.690523	\N
bc27b9f1-3997-4fa7-80d6-ec96117a328c	ORD-20261230-595020363A0106F4	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-595020363A0106F4	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-595020363A0106F4", "created_at": "2026-12-30T18:07:50+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-595020363A0106F4", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-595020363A0106F4", "payment_method": "upi_gpay"}, "cf_order_id": "1491779169016648704", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T18:07:50+05:30", "payment_session_id": "session_Nnj5M2elMUeT-4QJRTbfW-kN6LvKSgGrWlBTUZJhiGttpEP6ZYEQNNoNMl0x1JuuNl77h3x2OsLpDlHcBVUS1ZPER9GXbeKuuuUS1yewSrZ0-21nWwl3uaPNiPVUswpaymentpayment"}	\N	2026-12-30 12:37:49.851	2026-12-30 12:37:49.016734	\N
006d4b09-f188-4e55-9197-2ad09bbe9477	ORD-20261230-EEC92A2BA8419849	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-EEC92A2BA8419849	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-EEC92A2BA8419849", "created_at": "2026-12-30T21:43:22+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-EEC92A2BA8419849", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-EEC92A2BA8419849", "payment_method": "upi_gpay"}, "cf_order_id": "1491833411123319808", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T21:43:22+05:30", "payment_session_id": "session_uOjsseCRY_4ACOvuOmSDKajxicHx8M35aCRxt8Ffk27-DO_h0eSt-BujdlzvGbcclGNpgnJ5bQvYzDufn-TjfQ50TwEYckajhHX6TRbmZMiWbevBlnYfOqHUd4HuMApaymentpayment"}	\N	2026-12-30 16:13:22.149	2026-12-30 16:13:21.327229	\N
53287f1e-c75e-4226-a733-7888d2ed7dc1	ORD-20261230-30C1D7C52F1E6E42	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-30C1D7C52F1E6E42	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-30C1D7C52F1E6E42", "created_at": "2026-12-30T21:48:01+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-30C1D7C52F1E6E42", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-30C1D7C52F1E6E42", "payment_method": "upi_gpay"}, "cf_order_id": "1491834579765221888", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T21:48:01+05:30", "payment_session_id": "session_FTCdQaoJxUlwwmRpFv3P46BTacigZEmHZuyWCSy_DGTt8BG5xZu8fvk-JIPXtTD17BncEqfxmwt0WkHtsj1UxvdYTIEwtaIxYLJd_ZxjoKkr1ANeB0TzcNrmdqN4Agpaymentpayment"}	\N	2026-12-30 16:18:00.892	2026-12-30 16:18:00.26198	\N
54e64917-2cd8-4cd0-a8d5-8e1945466f5e	ORD-20261230-AB84373C95756CBD	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-AB84373C95756CBD	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-AB84373C95756CBD", "created_at": "2026-12-30T21:56:44+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-AB84373C95756CBD", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-AB84373C95756CBD", "payment_method": "upi_gpay"}, "cf_order_id": "1491836773553986048", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T21:56:44+05:30", "payment_session_id": "session_59UB_I3wKaL6sapJ5EfKHl7roDJOGMqr2ovwmU_KBV2VSFQy5rO-j48VOuJYJ57_f7G7O3vTnZ6Q7W6fa6XlEkyUbV73j-2_W9ftsYTZTtAp5SFJ08ebXym7FPcGMgpaymentpayment"}	\N	2026-12-30 16:26:43.959	2026-12-30 16:26:43.36834	\N
cbd5b642-d7f4-4345-beed-87719aaf74c1	ORD-20261230-BE673C477DC7C8C7	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261230-BE673C477DC7C8C7	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-BE673C477DC7C8C7", "created_at": "2026-12-30T21:57:55+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-BE673C477DC7C8C7", "payment_methods": "cc,dc"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-BE673C477DC7C8C7", "payment_method": "card"}, "cf_order_id": "1491837073203696640", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T21:57:55+05:30", "payment_session_id": "session_87c__bKHrw2Chzwbf5l9sMnb5QGa-IHUErTKkKoZJ19PKICoXCDVyD2ik-krgJg721_90iGvEniZIGPz1k_a7x6Pzt_4qYcgV7oIqVchMDw6m6w5Jhr9qvHhEyQK2wpaymentpayment"}	\N	2026-12-30 16:27:55.27	2026-12-30 16:27:54.698339	\N
a76f05d5-e731-4bd9-9662-6f10d3f1d3f4	ORD-20261230-19B105C763115805	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261230-19B105C763115805	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-19B105C763115805", "created_at": "2026-12-30T22:00:14+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-19B105C763115805", "payment_methods": "cc,dc"}, "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-19B105C763115805", "payment_method": "card"}, "cf_order_id": "1491837654479705088", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_uid": null, "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T22:00:14+05:30", "payment_session_id": "session_s3AM342nho09RFcf7QGZjX2j1JEWPJF3QRCf1DqQcpj0tCj9jvUFScdGjl8NjRPpAGJtRI3jtoxDuiDlBsjc6RilEgirde6NLBcBLxikEv4nxolFgkR22ipa7UJq9Apaymentpayment"}	\N	2026-12-30 16:30:13.95	2026-12-30 16:30:13.337561	\N
4732c591-f0c9-4831-8358-505f216b9ec3	ORD-20261230-08DB76981F7B5147	6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261230-08DB76981F7B5147	1491838298187928576	\N	INR	299900	150000	0	149900	\N	SUCCESS	RCPT-20261230-238EAEFC55902633	\N	2026-12-30 16:33:02.713	{"data": {"order": {"order_id": "ORD-20261230-08DB76981F7B5147", "order_note": null, "order_tags": {"user_id": "6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-08DB76981F7B5147", "payment_method": "card"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-30T22:02:47+05:30", "cf_payment_id": "1491838298187928576", "payment_group": "debit_card", "bank_reference": "1491838298187928576", "payment_amount": 1499, "payment_method": {"card": {"channel": null, "card_type": "debit_card", "card_number": "XXXXXXXXXXXX1007", "card_country": "IN", "card_network": "visa", "card_sub_type": "R", "card_bank_name": "DCB BANK", "card_network_reference_id": null}}, "payment_status": "SUCCESS", "payment_message": "Simulated response message", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "6d5ae9f04b8145909ccfcbc98fa96e72", "customer_name": "User-a9acw6", "customer_email": "aamir@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491838030822020096", "gateway_payment_id": "1491838298187928576", "gateway_settlement": "CASHFREE", "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_SUCCESS_WEBHOOK", "event_time": "2026-12-30T22:03:00+05:30"}	\N	2026-12-30 16:33:02.713	2026-12-30 16:31:42.838946	\N
82afc63b-4031-4e1b-92f9-0483f6dc19f0	ORD-20261230-53719283B0CE2332	892c1594-7ed6-4d6d-93a9-5a6cc7896226	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-53719283B0CE2332	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-53719283B0CE2332", "created_at": "2026-12-30T23:04:08+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-53719283B0CE2332", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "892c1594-7ed6-4d6d-93a9-5a6cc7896226", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-53719283B0CE2332", "payment_method": "upi_gpay"}, "cf_order_id": "1491853735382520832", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "892c15947ed64d6d93a95a6cc7896226", "customer_uid": null, "customer_name": "User-p9yo1a", "customer_email": "aamir123@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T23:04:08+05:30", "payment_session_id": "session_I58gm4PD7HM67srGHmIFLVczcxTtEMiY_ZRG39t8sHwaixpwlqxi7PBrsG1A7eE4WGq0N1ZxWJQsjfV3Qu_6u8DFer1J3zs0Mv9G6hgODpZx8k_y8IVLklai0CQMyQpaymentpayment"}	\N	2026-12-30 17:34:07.836	2026-12-30 17:34:07.385158	\N
3f7993df-e23e-444d-af38-9f697c23c363	ORD-20261230-6DE8836F3473E531	892c1594-7ed6-4d6d-93a9-5a6cc7896226	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	wallet	cashfree	ORD-20261230-6DE8836F3473E531	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-6DE8836F3473E531", "created_at": "2026-12-30T23:04:37+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-6DE8836F3473E531", "payment_methods": null}, "order_note": null, "order_tags": {"user_id": "892c1594-7ed6-4d6d-93a9-5a6cc7896226", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-6DE8836F3473E531", "payment_method": "wallet"}, "cf_order_id": "1491853859227490816", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "892c15947ed64d6d93a95a6cc7896226", "customer_uid": null, "customer_name": "User-p9yo1a", "customer_email": "aamir123@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-29T23:04:37+05:30", "payment_session_id": "session_USdnX53JyddzO8cWzg4t9JALGeKNRIgrOsJ2WtqNLI2aQ8MJLUWBbL25rLivz1jV-62Lrt3eZa2Lg6G0FOy7gvsUpUYfjVfIl9GPS8nOFTadRx0INbw_oJ08N3fB1gpaymentpayment"}	\N	2026-12-30 17:34:37.356	2026-12-30 17:34:36.923699	\N
416be86e-ce14-468b-918b-e201a5e45df0	ORD-20261230-9E548D4A9CFC1567	892c1594-7ed6-4d6d-93a9-5a6cc7896226	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	card	cashfree	ORD-20261230-9E548D4A9CFC1567	1491854849943067136	\N	INR	299900	150000	0	149900	\N	SUCCESS	RCPT-20261230-3B306CFF1B56A456	\N	2026-12-30 17:38:50.365	{"data": {"order": {"order_id": "ORD-20261230-9E548D4A9CFC1567", "order_note": null, "order_tags": {"user_id": "892c1594-7ed6-4d6d-93a9-5a6cc7896226", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-9E548D4A9CFC1567", "payment_method": "card"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-30T23:08:34+05:30", "cf_payment_id": "1491854849943067136", "payment_group": "debit_card", "bank_reference": "1491854849943067136", "payment_amount": 1499, "payment_method": {"card": {"channel": null, "card_type": "debit_card", "card_number": "XXXXXXXXXXXX1007", "card_country": "IN", "card_network": "visa", "card_sub_type": "R", "card_bank_name": "DCB BANK", "card_network_reference_id": null}}, "payment_status": "SUCCESS", "payment_message": "Simulated response message", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "892c15947ed64d6d93a95a6cc7896226", "customer_name": "User-p9yo1a", "customer_email": "aamir123@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491854072885580800", "gateway_payment_id": "1491854849943067136", "gateway_settlement": "CASHFREE", "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_SUCCESS_WEBHOOK", "event_time": "2026-12-30T23:08:48+05:30"}	\N	2026-12-30 17:38:50.365	2026-12-30 17:35:27.583887	\N
7096818e-a0c0-4a86-bd27-2e8d98592f05	ORD-20261230-C4F2DFFBA0ED919A	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-C4F2DFFBA0ED919A	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-C4F2DFFBA0ED919A", "created_at": "2026-12-31T02:01:30+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-C4F2DFFBA0ED919A", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-C4F2DFFBA0ED919A", "payment_method": "upi_gpay"}, "cf_order_id": "1491898370817317376", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_uid": null, "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-30T02:01:30+05:30", "payment_session_id": "session_6mOSDYaRCSSZGlAO5j82SSztgVPQ9AzoUqwN0oKXkqEpYAbC9jfdWyWzkvRuQYjFo4ZXQktRouJZYNOFldWkbqqn8SI0hucpEnSjez4Kufl7MuPpEfoWHTpkNqjBRwpaymentpayment"}	\N	2026-12-30 20:31:29.758	2026-12-30 20:31:29.266865	\N
bd62ac49-733a-4fcc-aa5d-f2a85bacfa29	ORD-20261230-23B037D2770647C8	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-23B037D2770647C8	\N	\N	INR	299900	150000	0	149900	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-23B037D2770647C8", "created_at": "2026-12-31T02:14:38+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-23B037D2770647C8", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-23B037D2770647C8", "payment_method": "upi_gpay"}, "cf_order_id": "1491901678110151680", "cart_details": null, "order_amount": 1499, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_uid": null, "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-30T02:14:38+05:30", "payment_session_id": "session__ke0nnfKLMjjkIm-H6sEp5AItcOP2s9mrqzExVAg6IT4BVcTlqteAtmCayursvcxfqFX9kotmlXBiT94XDUNRup_nmpCHKfaipPeegSvVf5N2xEvaH-OpnGKmpdrnApaymentpayment"}	\N	2026-12-30 20:44:38.263	2026-12-30 20:44:37.593005	\N
95ab9181-3f5b-475f-9766-fe1bc885467e	ORD-20261230-06CD1F30B126D812	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	103daf9a-6b5d-4b83-9430-66859edde759	CLASS6SAVE15	English	upi_gpay	cashfree	ORD-20261230-06CD1F30B126D812	\N	\N	INR	299900	150000	22485	127415	\N	PENDING	\N	\N	\N	{"entity": "order", "order_id": "ORD-20261230-06CD1F30B126D812", "created_at": "2026-12-31T02:17:19+05:30", "order_meta": {"notify_url": null, "return_url": "http://localhost:3000/payment/result?order_id=ORD-20261230-06CD1F30B126D812", "payment_methods": "upi"}, "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-06CD1F30B126D812", "payment_method": "upi_gpay"}, "cf_order_id": "1491902351329498112", "cart_details": null, "order_amount": 1274.15, "order_splits": [], "order_status": "ACTIVE", "terminal_data": null, "order_currency": "INR", "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_uid": null, "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "order_expiry_time": "2027-01-30T02:17:19+05:30", "payment_session_id": "session_KPQosv-heB-U34QHhtotpCyslk6-MmQn7Tg05qsj6MN3AICME3U9pLKpL-_T4fcbMwcQwYSG4wT6LD74a1CIS_Qg7HjtKZHCrwJWEt-z_JbMrHAj6bUNw9Nrow4xRQpaymentpayment"}	\N	2026-12-30 20:47:18.772	2026-12-30 20:47:18.28413	\N
9e906459-07e6-439a-9432-b88cf8363037	ORD-20261230-0A31AA3322A200F6	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-0A31AA3322A200F6	1491906577962949120	\N	INR	299900	150000	0	149900	\N	FAILED	\N	Simulated response message	\N	{"data": {"order": {"order_id": "ORD-20261230-0A31AA3322A200F6", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-0A31AA3322A200F6", "payment_method": "upi_gpay"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:34:06+05:30", "cf_payment_id": "1491906577962949120", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1499, "payment_method": {"upi": {"upi_id": "1491906577962949120", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "Simulated response message", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491906310463067136", "gateway_payment_id": "1491906577962949120", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T02:35:11+05:30"}	\N	2026-12-30 21:05:12.336	2026-12-30 21:03:02.128392	\N
9044bfc9-0ce8-4d51-88ab-cb7ca17655f7	ORD-20261230-7E25CB0B6865C211	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-7E25CB0B6865C211	1491898088263834112	\N	INR	299900	150000	0	149900	\N	FAILED	\N	User dropped and did not complete the two factor authentication	\N	{"data": {"order": {"order_id": "ORD-20261230-7E25CB0B6865C211", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-7E25CB0B6865C211", "payment_method": "upi_gpay", "orderTerminationReason": "No reason provided"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:00:22+05:30", "cf_payment_id": "1491898088263834112", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1499, "payment_method": {"upi": {"upi_id": "1491898088263834112", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "User dropped and did not complete the two factor authentication", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491897442403932672", "gateway_payment_id": "1491898088263834112", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T04:00:26+05:30"}	\N	2026-12-30 22:30:28.785	2026-12-30 20:27:47.674783	\N
18e980f0-0c2d-4f89-b355-bb18abd7bef4	ORD-20261230-F0D3EEF697AA05AF	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-F0D3EEF697AA05AF	1491900928164402176	\N	INR	299900	150000	0	149900	\N	FAILED	\N	User dropped and did not complete the two factor authentication	\N	{"data": {"order": {"order_id": "ORD-20261230-F0D3EEF697AA05AF", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-F0D3EEF697AA05AF", "payment_method": "upi_gpay", "orderTerminationReason": "I didn't find the payment mode I was looking for"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:11:39+05:30", "cf_payment_id": "1491900928164402176", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1499, "payment_method": {"upi": {"upi_id": "1491900928164402176", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "User dropped and did not complete the two factor authentication", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491900846740134400", "gateway_payment_id": "1491900928164402176", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T04:11:42+05:30"}	\N	2026-12-30 22:41:45.001	2026-12-30 20:41:19.459793	\N
4d21c622-554f-4f85-a234-c1cb93a55ddd	ORD-20261230-2DC7E72193B7C415	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	103daf9a-6b5d-4b83-9430-66859edde759	CLASS6SAVE15	English	upi_gpay	cashfree	ORD-20261230-2DC7E72193B7C415	1491905535623879168	\N	INR	299900	150000	22485	127415	\N	FAILED	\N	User dropped and did not complete the two factor authentication	\N	{"data": {"order": {"order_id": "ORD-20261230-2DC7E72193B7C415", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-2DC7E72193B7C415", "payment_method": "upi_gpay"}, "order_amount": 1274.15, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:29:58+05:30", "cf_payment_id": "1491905535623879168", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1274.15, "payment_method": {"upi": {"upi_id": "1491905535623879168", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "User dropped and did not complete the two factor authentication", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491905508843248128", "gateway_payment_id": "1491905535623879168", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T04:30:02+05:30"}	\N	2026-12-30 23:00:08.464	2026-12-30 20:59:50.923209	\N
b2d90540-24e4-4d15-87c0-7be86b5809e6	ORD-20261230-F8EBA27B749BE106	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-F8EBA27B749BE106	1491907463422466560	\N	INR	299900	150000	0	149900	\N	FAILED	\N	User dropped and did not complete the two factor authentication	\N	{"data": {"order": {"order_id": "ORD-20261230-F8EBA27B749BE106", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-F8EBA27B749BE106", "payment_method": "upi_gpay", "orderTerminationReason": "No reason provided"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:37:38+05:30", "cf_payment_id": "1491907463422466560", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1499, "payment_method": {"upi": {"upi_id": "1491907463422466560", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "User dropped and did not complete the two factor authentication", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491907438948946944", "gateway_payment_id": "1491907463422466560", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T04:37:39+05:30"}	\N	2026-12-30 23:07:43.041	2026-12-30 21:07:31.304718	\N
8dfd7008-be67-4b5a-942c-0b442a0488b3	ORD-20261230-71A0AFAF4E5780D9	31568a3b-1ff8-40ef-bfa8-74ae57449199	cf411a34-ba0a-45f2-999a-a1a505556722	\N	\N	English	upi_gpay	cashfree	ORD-20261230-71A0AFAF4E5780D9	1491908041422967808	\N	INR	299900	150000	0	149900	\N	FAILED	\N	User dropped and did not complete the two factor authentication	\N	{"data": {"order": {"order_id": "ORD-20261230-71A0AFAF4E5780D9", "order_note": null, "order_tags": {"user_id": "31568a3b-1ff8-40ef-bfa8-74ae57449199", "course_id": "cf411a34-ba0a-45f2-999a-a1a505556722", "order_number": "ORD-20261230-71A0AFAF4E5780D9", "payment_method": "upi_gpay"}, "order_amount": 1499, "order_currency": "INR"}, "payment": {"auth_id": null, "payment_time": "2026-12-31T02:39:55+05:30", "cf_payment_id": "1491908041422967808", "payment_group": "upi", "bank_reference": "1234567890", "payment_amount": 1499, "payment_method": {"upi": {"upi_id": "1491908041422967808", "channel": "qrcode", "upi_instrument": "UPI", "upi_payer_ifsc": null, "upi_instrument_number": null, "upi_payer_account_number": null}}, "payment_status": "USER_DROPPED", "payment_message": "User dropped and did not complete the two factor authentication", "payment_currency": "INR", "payment_surcharge": {"payment_surcharge_service_tax": 0, "payment_surcharge_service_charge": 0}, "international_payment": null}, "payment_offers": null, "customer_details": {"customer_id": "31568a3b1ff840efbfa874ae57449199", "customer_name": "User-7vv0q6", "customer_email": "aamir845@yopmail.com", "customer_phone": "9999999999"}, "terminal_details": null, "payment_gateway_details": {"gateway_name": "CASHFREE", "gateway_order_id": "1491907733187516928", "gateway_payment_id": "1491908041422967808", "gateway_settlement": null, "gateway_status_code": null, "gateway_reference_name": null, "gateway_order_reference_id": "null"}}, "type": "PAYMENT_USER_DROPPED_WEBHOOK", "event_time": "2026-12-31T04:40:02+05:30"}	\N	2026-12-30 23:10:02.811	2026-12-30 21:08:41.431968	\N
\.


--
-- Data for Name: practice_test_attempts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_test_attempts (id, user_id, test_id, test_title, test_type, score, total_marks, correct_count, wrong_count, skipped_count, accuracy_percent, time_taken_sec, submitted_at, answers, review_ids, subject_breakdown, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: practice_test_bookmarks; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_test_bookmarks (id, user_id, question_id, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: practice_test_questions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_test_questions (id, test_id, section_id, question, options, correct_index, explanation, topper_time_sec, display_order, updated_at, created_at, deleted_at) FROM stdin;
7727d58a-70ee-4f26-8a9c-c4e6e994ea43	b8713e89-38eb-4172-a012-4ee6f47e237f	7f5ceee1-5781-4702-82e5-9e88efad5086	What is the value of (-15) + 8?	["-7", "7", "-23", "23"]	0	When adding a positive integer to a negative integer, subtract their absolute values and keep the sign of the number with the greater absolute value. Therefore, (-15) + 8 = -7.	20	1	\N	2026-12-27 20:25:11.226834	\N
41ff1eef-18c2-40d1-9c86-41fb1f4ca5df	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	Which of the following is an important part of scientific investigation?	["Observation and experimentation", "Guessing without evidence", "Ignoring results", "Memorising opinions"]	0	Scientific investigation involves careful observation, asking questions, conducting experiments and analysing results to develop reliable conclusions.	20	1	\N	2026-12-27 20:54:45.011877	\N
950c8302-f8b0-46a0-8c15-8225b0f56188	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	Which instrument is used to observe very small objects?	["Telescope", "Microscope", "Thermometer", "Barometer"]	1	A microscope magnifies very small objects so that their details can be observed.	20	2	\N	2026-12-27 20:55:30.066886	\N
2b59fd99-4f2e-44cc-9b14-885185c86f3d	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	Why do scientists repeat experiments?	["To waste time", "To change results", "To check the consistency of results", "To avoid observations"]	2	Repeating experiments helps scientists check whether the results are consistent and reliable.	25	3	\N	2026-12-27 20:55:58.637024	\N
822b33e2-24ae-4c7a-8e88-648567eec4c8	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	Which sense organ helps us observe colours?	["Eyes", "Ears", "Nose", "Tongue"]	0	Our eyes help us see and observe colours, shapes and other visual details.	15	4	\N	2026-12-27 20:56:33.236851	\N
304e131a-364f-4cc2-b76f-0a70d18b0c07	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	What should scientists do after collecting experimental data?	["Ignore the data", "Analyse and interpret the data", "Delete all observations", "Change the measurements"]	1	Scientists analyse and interpret collected data to identify patterns and draw evidence-based conclusions.	25	5	\N	2026-12-27 20:57:14.446978	\N
\.


--
-- Data for Name: practice_test_sections; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_test_sections (id, test_id, name, display_order, updated_at, created_at, deleted_at) FROM stdin;
7f5ceee1-5781-4702-82e5-9e88efad5086	b8713e89-38eb-4172-a012-4ee6f47e237f	Integers - Multiple Choice Questions	1	\N	2026-12-27 19:10:00.927025	\N
9ae1fc6d-81b2-4e77-8dc5-92b1811c321e	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	Class 6 Science Chapter 1 - Weekly Test Session	1	\N	2026-12-27 20:51:18.816915	\N
\.


--
-- Data for Name: practice_test_solved_questions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_test_solved_questions (id, test_id, section, marks, question, answer, steps, display_order, updated_at, created_at, deleted_at) FROM stdin;
8cdec23e-cf34-418a-b162-4aecc841918c	b8713e89-38eb-4172-a012-4ee6f47e237f	Integers - Addition and Subtraction	1	What is the value of (-15) + 8?	-7	["Step 1: Write the given expression: (-15) + 8.", "Step 2: Identify the integers: -15 is a negative integer and 8 is a positive integer.", "Step 3: Subtract their absolute values: 15 - 8 = 7.", "Step 4: Keep the negative sign because 15 has the greater absolute value.", "Step 5: Therefore, (-15) + 8 = -7.", "Final Answer: -7."]	1	\N	2026-12-27 20:29:25.787018	\N
02f9e904-2f4e-41d1-98d2-9762ff799c1f	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	The Wonderful World of Science	1	What is science?	Science is the systematic study of the natural world through observation, experimentation and evidence.	["Observe the natural world and identify something interesting.", "Ask questions about the observations.", "Form ideas or possible explanations.", "Conduct experiments to test those ideas.", "Analyse the results and draw conclusions based on evidence."]	1	\N	2026-12-27 20:58:10.431922	\N
62abb220-1aa9-44e4-8c5a-b379bc20f970	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	The Wonderful World of Science	1	Why is observation important in science?	Observation helps us collect information and understand natural phenomena.	["Carefully observe an object or event.", "Notice its features and changes.", "Record the observations.", "Use the collected information to investigate questions."]	2	\N	2026-12-27 20:58:24.971905	\N
2fdeec72-44ee-4a61-a8ba-cfc849d5b15e	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	The Wonderful World of Science	2	What is an experiment?	An experiment is a scientific activity performed to test an idea or find answers to a question.	["Identify the question to investigate.", "Plan a suitable experiment.", "Perform the experiment carefully.", "Observe and record the results.", "Analyse the results and draw a conclusion."]	3	\N	2026-12-27 20:58:38.081765	\N
05fd62a6-13a9-4f2b-9d06-a060f26084e5	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	The Wonderful World of Science	2	Write any two ways science helps us in daily life.	Science helps us in healthcare and communication.	["Healthcare: Medicines and medical equipment help prevent, diagnose and treat diseases.", "Communication: Mobile phones and the internet help people communicate over long distances."]	4	\N	2026-12-27 20:58:48.931822	\N
5469acef-64d7-49c7-b1b5-59bd573f1e3b	dbbfc6ca-6c22-43ba-84f8-26a621a8596b	The Wonderful World of Science	2	Why should scientists repeat experiments?	Scientists repeat experiments to check the consistency and reliability of results.	["Perform the experiment and record the results.", "Repeat the experiment under similar conditions.", "Compare the results.", "Check whether the findings are consistent."]	5	\N	2026-12-27 20:59:02.361909	\N
\.


--
-- Data for Name: practice_tests; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.practice_tests (id, slug, type, title, subject, description, duration_minutes, positive_marks, negative_marks, year, chapter, xp_reward, badge_label, is_highlighted, instructions, status, published_at, display_order, metadata, updated_at, created_at, deleted_at) FROM stdin;
b8713e89-38eb-4172-a012-4ee6f47e237f	class-7-mathematics-integers-test-1	tests	Class 7 Mathematics - Integers Chapter Test	Mathematics	Test your understanding of integers, positive and negative numbers, number line representation, comparison, addition, subtraction, multiplication and division. This assessment is designed to evaluate your mathematical knowledge and problem-solving skills.	30	4	1	2026-2027	Integers	100	Integer Master	t	["Read all questions carefully before answering.", "The total test duration is 30 minutes.", "Each correct answer carries 4 marks.", "Each incorrect answer carries 1 negative mark.", "No marks will be deducted for unanswered questions.", "Do not refresh or close the test during submission.", "Use the remaining time wisely.", "Submit your answers before the timer expires."]	DRAFT	2026-12-27 19:09:17.802132	1	\N	\N	2026-12-27 19:09:17.802132	\N
dbbfc6ca-6c22-43ba-84f8-26a621a8596b	class-6-science-chapter-1-test	tests	Class 6 Science - Chapter 1 Test	Science	Test your understanding of The Wonderful World of Science. This test covers scientific thinking, observation, experiments, discoveries and the importance of science in everyday life.	30	4	1	2026-2027	The Wonderful World of Science	100	Young Scientist	t	["Read all questions carefully.", "This test contains multiple-choice questions.", "Each correct answer carries 4 marks.", "Each incorrect answer deducts 1 mark.", "Do not refresh the page during the test.", "Submit your answers before the time expires."]	DRAFT	2026-12-27 20:50:24.346886	1	\N	\N	2026-12-27 20:50:24.346886	\N
\.


--
-- Data for Name: user_referrals; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.user_referrals (id, referrer_id, referred_user_id, referred_at, updated_at, created_at, deleted_at) FROM stdin;
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, auth_id, referral_code, nick_name, avatar, bio, status, status_updated_at, status_updated_by, status_reason, marketing_consent, accepted_terms_at, accepted_privacy_at, updated_at, created_at, deleted_at) FROM stdin;
1cf0ffaa-db84-4e69-a536-e7ac25a96313	7b2a6c98-706d-413a-b6bf-85c7a9fdb669	4308CFBFDF0	User-tpw1z4			ACTIVE	\N	\N	\N	t	2026-12-12 02:16:29.049	2026-12-12 02:16:29.049	\N	2026-12-12 02:16:29.208058	\N
0cb9edcc-4c26-4467-92b0-a38ee900dc10	ede5f221-9cca-4912-a97e-3ba6b0e66094	F493D3F4709	User-6tjtq9			ACTIVE	\N	\N	\N	t	2026-12-12 04:51:44.978	2026-12-12 04:51:44.978	\N	2026-12-12 04:51:45.127309	\N
85babb5f-b0cd-4b47-8890-80f4318fc965	b0feb7de-8ee9-43c7-8922-4a315aa41756	FF425FDB331	User-jq8rk3			ACTIVE	\N	\N	\N	t	2026-12-12 09:47:21.372	2026-12-12 09:47:21.372	\N	2026-12-12 09:47:21.519569	\N
6d5ae9f0-4b81-4590-9ccf-cbc98fa96e72	5920137f-55fd-464d-bb57-240423b425f8	35DFE022648	User-a9acw6			ACTIVE	\N	\N	\N	t	2026-12-12 12:57:54.018	2026-12-12 12:57:54.018	\N	2026-12-12 12:57:54.174436	\N
0d5650fa-7bad-4ca4-b7d0-37a888d607a9	df685c87-683f-48ec-958c-8f062a7365e4	94E6437D3EB	User-m3bd20			ACTIVE	\N	\N	\N	t	2026-12-12 13:22:29.311	2026-12-12 13:22:29.311	\N	2026-12-12 13:22:29.460757	\N
31568a3b-1ff8-40ef-bfa8-74ae57449199	411c5383-38dc-4c61-aebc-c400eaf7629a	F8564B640A7	User-7vv0q6			ACTIVE	\N	\N	\N	t	2026-12-13 11:12:45.452	2026-12-13 11:12:45.452	\N	2026-12-13 11:12:45.603938	\N
b49d299f-edaf-4391-b73d-5ec9c94b6929	aa8e1c67-9c50-4625-8ddb-9f4ea27acbad	50337E6E680	User-gxaq3a			ACTIVE	\N	\N	\N	t	2026-12-13 18:09:31.379	2026-12-13 18:09:31.379	\N	2026-12-13 18:09:31.526582	\N
bd18aadb-74cd-4b4e-8e17-49dd8f5f097b	e77ba156-fe0f-4edc-b884-971645a27105	0A723D8949E	User-7lfk4q			ACTIVE	\N	\N	\N	t	2026-12-14 11:11:20.289	2026-12-14 11:11:20.289	\N	2026-12-14 11:11:20.442775	\N
6038f297-6679-4afe-9507-1a58ea7c0fa6	e84d47b8-1ce7-4eac-805e-f06f3ad53865	DDD184E50ED	User-vuq0bl			ACTIVE	\N	\N	\N	t	2026-12-14 11:39:29.973	2026-12-14 11:39:29.973	\N	2026-12-14 11:39:30.121046	\N
757961fc-8414-40db-97cf-74adca046427	366a37f9-2cde-4120-a47b-0fd42ec7ca3c	E39228C7CB8	User-e3mykb			ACTIVE	\N	\N	\N	t	2026-12-14 21:11:37.53	2026-12-14 21:11:37.53	\N	2026-12-14 21:11:37.686802	\N
fe022f2c-51ec-49e3-8c0c-c9780ec0cb8b	c76f21db-e43b-4f23-bd0a-cb5ebb158ca4	FD95E564266	User-5bzcj8			ACTIVE	\N	\N	\N	t	2026-12-15 01:54:10.611	2026-12-15 01:54:10.611	\N	2026-12-15 01:54:10.759968	\N
51a736ab-718e-418a-ad63-17fc7516c008	89f6eb21-9dce-4a19-a33a-c3105c82010a	B241E4F0FD6	User-cbbwpr			ACTIVE	\N	\N	\N	t	2026-12-15 02:36:42.245	2026-12-15 02:36:42.245	\N	2026-12-15 02:36:42.39415	\N
f20c342b-e718-4410-90c3-e04ad6ffe932	1bd2cde6-2860-412f-b741-1362c75f94d6	C2CCD472D45	User-3tfqzc			ACTIVE	\N	\N	\N	t	2026-12-15 05:47:31.416	2026-12-15 05:47:31.416	\N	2026-12-15 05:47:31.569174	\N
e9f6685e-566d-4595-8c36-54ad2aa7fb5f	68c62aff-2362-4264-8a85-2794248fd1cd	562A2DC8CB9	User-ghxv0g			ACTIVE	\N	\N	\N	t	2026-12-15 06:14:52.578	2026-12-15 06:14:52.578	\N	2026-12-15 06:14:52.73462	\N
7e69a594-feb6-440a-9498-54ca51126dc4	09e43584-d333-4ee8-833a-6e61efe4a5c6	8F379107384	User-fofl1s			ACTIVE	\N	\N	\N	t	2026-12-15 08:42:56.569	2026-12-15 08:42:56.569	\N	2026-12-15 08:42:56.717714	\N
f9e49fc4-8f2b-46ba-9a69-e2f7b41abf07	e974dc51-83bd-416e-b926-641750cd28a6	37899AE9F49	User-t1gnri			ACTIVE	\N	\N	\N	t	2026-12-15 09:49:21.424	2026-12-15 09:49:21.424	\N	2026-12-15 09:49:21.576903	\N
de8e7aa5-cb71-42a3-bd81-c5e6c9f1c90c	f3f85bb8-d23e-4464-a4ee-2f4f3c2e3970	4E9A971BDBA	User-xace3r			ACTIVE	\N	\N	\N	t	2026-12-15 09:58:34.383	2026-12-15 09:58:34.383	\N	2026-12-15 09:58:34.533477	\N
1fdbb16e-24aa-4321-a591-70b52d0474d4	7d922e15-8dc9-4560-bacc-f098aea357a5	BFA591AF7B7	User-gd7vv1			ACTIVE	\N	\N	\N	t	2026-12-15 10:24:25.904	2026-12-15 10:24:25.904	\N	2026-12-15 10:24:26.07023	\N
75d78377-5606-45d9-ab03-3b7c0f3d6e75	45661579-bab0-4c64-ada5-ac4e6af45b93	57CD6D39107	User-ky1juh			ACTIVE	\N	\N	\N	t	2026-12-15 10:41:59.262	2026-12-15 10:41:59.262	\N	2026-12-15 10:41:59.415014	\N
df9942d3-d74d-4b8c-b15d-0fb4384b158e	8bf93129-59f6-4668-a76a-65c9451670d9	0A1CEF05B29	User-hmaoof			ACTIVE	\N	\N	\N	t	2026-12-15 11:14:01.792	2026-12-15 11:14:01.792	\N	2026-12-15 11:14:01.942913	\N
00b86544-31e6-4b69-b915-024731684060	3b7dd41e-f2a9-4e80-8e35-18dd3e52831d	A5050195A37	User-p1c70m			ACTIVE	\N	\N	\N	t	2026-12-15 11:23:03.154	2026-12-15 11:23:03.154	\N	2026-12-15 11:23:03.309971	\N
3b663d3b-be60-446e-bcac-099c021ebe37	a56b0e59-55fa-4dd6-9de2-9d2cbb3dc2cb	4110F1BAB6A	User-exqrtx			ACTIVE	\N	\N	\N	t	2026-12-16 11:53:59.836	2026-12-16 11:53:59.836	\N	2026-12-16 11:53:59.992878	\N
b919a5b7-dd37-4d79-9ae3-d72e0a43c28a	adbc73c5-45bb-4531-91a9-8c6848b2d472	222A12A890B	User-ff2k5r			ACTIVE	\N	\N	\N	t	2026-12-18 11:49:35.546	2026-12-18 11:49:35.546	\N	2026-12-18 11:49:35.703071	\N
904ca667-fbe6-48d0-982a-846d472452c4	b0746057-6ab1-41a6-9481-d424a3f994e0	5EC022ABD77	User-rpqmn8			ACTIVE	\N	\N	\N	t	2026-12-26 01:13:09.84	2026-12-26 01:13:09.84	\N	2026-12-26 01:13:10.005804	\N
adb9a5e3-2f23-4f2e-a3bc-5247aab90053	ea6b6915-1c52-433a-bf4a-e6515a0a0555	62A38902B6F	User-g2cja4			ACTIVE	\N	\N	\N	t	2026-12-26 01:18:13.259	2026-12-26 01:18:13.259	\N	2026-12-26 01:18:13.416114	\N
892c1594-7ed6-4d6d-93a9-5a6cc7896226	4aee5075-464b-4837-b7a5-e4e367c54812	A19C780E838	User-p9yo1a			ACTIVE	\N	\N	\N	t	2026-12-26 13:19:45.961	2026-12-26 13:19:45.961	\N	2026-12-26 13:19:46.111373	\N
58e6b96d-e96a-48f1-886d-e1760942c4e3	af44c98a-c810-42ad-a7c3-a2cb49e7c79c	59A9292B9D1	User-gunk1d			ACTIVE	\N	\N	\N	t	2026-12-26 13:20:18.776	2026-12-26 13:20:18.776	\N	2026-12-26 13:20:18.925961	\N
da6aa50b-5625-483d-99f2-61c5c9d7c65e	f95d1011-04c7-41f1-93e0-322caa81bd07	E94F98C8680	User-6bn9zz			ACTIVE	\N	\N	\N	t	2026-12-28 10:06:13.546	2026-12-28 10:06:13.546	\N	2026-12-28 10:06:13.693202	\N
d84038c6-e81e-41a8-8abf-2ef757058f40	d39e3a02-f039-481a-b08f-400ab222e335	662DB8E3116	gurukulcc			ACTIVE	\N	\N	\N	t	2026-12-28 13:51:17.769	2026-12-28 13:51:17.769	\N	2026-12-28 13:51:17.933669	\N
120a098d-d4b1-4ee0-81c9-203a5e4fb597	7c1cb352-90c3-4d93-93b1-552f48e37090	815F2C42D5D	User-bbd3y8			ACTIVE	\N	\N	\N	t	2026-12-29 13:01:55.107	2026-12-29 13:01:55.107	\N	2026-12-29 13:01:55.260927	\N
e9308729-23a0-4f1c-bef0-f881a9465048	14937336-c451-4d19-bc1b-4cc844da3b3a	5FD04924976	User-54wk5p			ACTIVE	\N	\N	\N	t	2026-12-29 13:16:30.444	2026-12-29 13:16:30.444	\N	2026-12-29 13:16:30.601415	\N
b9c5f503-ed64-4d73-8178-4d59877a0363	f2f38cb8-5ac3-42cb-9f47-4372dc07c40e	DD9ECD70F14	User-5ye9mt			ACTIVE	\N	\N	\N	t	2026-12-29 13:18:10.902	2026-12-29 13:18:10.902	\N	2026-12-29 13:18:11.058185	\N
63b5f022-7e18-4895-8c5f-dfa5eb8fdc50	75f70715-ff46-4ed2-8fb6-9f2cf9bf53b0	75C56A73AB6	User-vcj1gl			ACTIVE	\N	\N	\N	t	2026-12-29 16:56:24.54	2026-12-29 16:56:24.54	\N	2026-12-29 16:56:24.690467	\N
3d52674d-d388-4f33-868d-d02d214e4e2a	4192cf8f-e412-4f4f-a5d7-4f6640a4ff78	E3B51B75893	User-b1jd5a			ACTIVE	\N	\N	\N	t	2026-12-29 17:44:08.688	2026-12-29 17:44:08.688	\N	2026-12-29 17:44:08.834607	\N
627cd1d8-23ac-4162-9536-9d3039c58c5b	6f9ec8ac-2f1f-47b1-b9bf-efead84be066	3A5240C5CF1	User-cfe4s5			ACTIVE	\N	\N	\N	t	2026-12-29 22:36:25.525	2026-12-29 22:36:25.525	\N	2026-12-29 22:36:25.672882	\N
\.


--
-- Name: auth_rate_limits auth_rate_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_rate_limits
    ADD CONSTRAINT auth_rate_limits_pkey PRIMARY KEY (id);


--
-- Name: auths auths_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auths
    ADD CONSTRAINT auths_email_key UNIQUE (email);


--
-- Name: auths auths_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auths
    ADD CONSTRAINT auths_pkey PRIMARY KEY (id);


--
-- Name: batch_courses batch_courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batch_courses
    ADD CONSTRAINT batch_courses_pkey PRIMARY KEY (id);


--
-- Name: batches batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_pkey PRIMARY KEY (id);


--
-- Name: coupons coupons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_pkey PRIMARY KEY (id);


--
-- Name: course_enrollments course_enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_pkey PRIMARY KEY (id);


--
-- Name: course_faculties course_faculties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_faculties
    ADD CONSTRAINT course_faculties_pkey PRIMARY KEY (id);


--
-- Name: course_lessons course_lessons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_lessons
    ADD CONSTRAINT course_lessons_pkey PRIMARY KEY (id);


--
-- Name: course_materials course_materials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_materials
    ADD CONSTRAINT course_materials_pkey PRIMARY KEY (id);


--
-- Name: course_sections course_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_sections
    ADD CONSTRAINT course_sections_pkey PRIMARY KEY (id);


--
-- Name: course_subjects course_subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_subjects
    ADD CONSTRAINT course_subjects_pkey PRIMARY KEY (id);


--
-- Name: course_timetables course_timetables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_timetables
    ADD CONSTRAINT course_timetables_pkey PRIMARY KEY (id);


--
-- Name: courses courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (id);


--
-- Name: faculties faculties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faculties
    ADD CONSTRAINT faculties_pkey PRIMARY KEY (id);


--
-- Name: lesson_progress lesson_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_pkey PRIMARY KEY (id);


--
-- Name: material_completions material_completions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_completions
    ADD CONSTRAINT material_completions_pkey PRIMARY KEY (id);


--
-- Name: one_time_tokens one_time_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.one_time_tokens
    ADD CONSTRAINT one_time_tokens_pkey PRIMARY KEY (id);


--
-- Name: payment_orders payment_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_orders
    ADD CONSTRAINT payment_orders_pkey PRIMARY KEY (id);


--
-- Name: practice_test_attempts practice_test_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_attempts
    ADD CONSTRAINT practice_test_attempts_pkey PRIMARY KEY (id);


--
-- Name: practice_test_bookmarks practice_test_bookmarks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_bookmarks
    ADD CONSTRAINT practice_test_bookmarks_pkey PRIMARY KEY (id);


--
-- Name: practice_test_questions practice_test_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_questions
    ADD CONSTRAINT practice_test_questions_pkey PRIMARY KEY (id);


--
-- Name: practice_test_sections practice_test_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_sections
    ADD CONSTRAINT practice_test_sections_pkey PRIMARY KEY (id);


--
-- Name: practice_test_solved_questions practice_test_solved_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_solved_questions
    ADD CONSTRAINT practice_test_solved_questions_pkey PRIMARY KEY (id);


--
-- Name: practice_tests practice_tests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_tests
    ADD CONSTRAINT practice_tests_pkey PRIMARY KEY (id);


--
-- Name: user_referrals user_referrals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_referrals
    ADD CONSTRAINT user_referrals_pkey PRIMARY KEY (id);


--
-- Name: users users_nick_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_nick_name_key UNIQUE (nick_name);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_referral_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_referral_code_key UNIQUE (referral_code);


--
-- Name: auth_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_idx ON public.auths USING btree (id);


--
-- Name: auth_rate_blocked_until_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_rate_blocked_until_idx ON public.auth_rate_limits USING btree (blocked_until);


--
-- Name: auth_rate_email_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_rate_email_type_idx ON public.auth_rate_limits USING btree (email, limit_type);


--
-- Name: auth_rate_ip_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_rate_ip_type_idx ON public.auth_rate_limits USING btree (ip_address, limit_type);


--
-- Name: auth_rate_window_end_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_rate_window_end_idx ON public.auth_rate_limits USING btree (window_end);


--
-- Name: auths_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auths_email_idx ON public.auths USING btree (email);


--
-- Name: auths_phone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auths_phone_idx ON public.auths USING btree (phone);


--
-- Name: batch_courses_batch_course_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX batch_courses_batch_course_unique ON public.batch_courses USING btree (batch_id, course_id);


--
-- Name: batch_courses_batch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batch_courses_batch_idx ON public.batch_courses USING btree (batch_id);


--
-- Name: batch_courses_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batch_courses_course_idx ON public.batch_courses USING btree (course_id);


--
-- Name: batches_code_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX batches_code_unique ON public.batches USING btree (code);


--
-- Name: batches_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX batches_status_idx ON public.batches USING btree (status);


--
-- Name: coupons_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupons_active_idx ON public.coupons USING btree (is_active);


--
-- Name: coupons_code_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX coupons_code_unique ON public.coupons USING btree (code);


--
-- Name: coupons_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupons_course_idx ON public.coupons USING btree (course_id);


--
-- Name: course_enrollments_batch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_enrollments_batch_idx ON public.course_enrollments USING btree (batch_id);


--
-- Name: course_enrollments_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_enrollments_course_idx ON public.course_enrollments USING btree (course_id);


--
-- Name: course_enrollments_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_enrollments_status_idx ON public.course_enrollments USING btree (status);


--
-- Name: course_enrollments_user_course_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX course_enrollments_user_course_unique ON public.course_enrollments USING btree (user_id, course_id);


--
-- Name: course_enrollments_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_enrollments_user_idx ON public.course_enrollments USING btree (user_id);


--
-- Name: course_faculties_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_faculties_course_idx ON public.course_faculties USING btree (course_id);


--
-- Name: course_faculties_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX course_faculties_unique ON public.course_faculties USING btree (course_id, faculty_id);


--
-- Name: course_lessons_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_lessons_course_idx ON public.course_lessons USING btree (course_id);


--
-- Name: course_lessons_section_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_lessons_section_order_idx ON public.course_lessons USING btree (section_id, display_order);


--
-- Name: course_lessons_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_lessons_subject_idx ON public.course_lessons USING btree (subject_id);


--
-- Name: course_materials_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_category_idx ON public.course_materials USING btree (category);


--
-- Name: course_materials_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_course_idx ON public.course_materials USING btree (course_id);


--
-- Name: course_materials_lesson_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_lesson_idx ON public.course_materials USING btree (lesson_id);


--
-- Name: course_materials_section_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_section_idx ON public.course_materials USING btree (section_id);


--
-- Name: course_materials_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_subject_idx ON public.course_materials USING btree (subject_id);


--
-- Name: course_sections_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_sections_category_idx ON public.course_sections USING btree (category);


--
-- Name: course_sections_course_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_sections_course_subject_idx ON public.course_sections USING btree (course_id, subject_id);


--
-- Name: course_sections_subject_chapter_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX course_sections_subject_chapter_unique ON public.course_sections USING btree (subject_id, chapter_number);


--
-- Name: course_subjects_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_subjects_course_idx ON public.course_subjects USING btree (course_id);


--
-- Name: course_subjects_course_slug_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX course_subjects_course_slug_unique ON public.course_subjects USING btree (course_id, slug);


--
-- Name: course_timetables_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_timetables_course_idx ON public.course_timetables USING btree (course_id);


--
-- Name: courses_board_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_board_idx ON public.courses USING btree (board);


--
-- Name: courses_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_category_idx ON public.courses USING btree (category);


--
-- Name: courses_class_level_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_class_level_idx ON public.courses USING btree (class_level);


--
-- Name: courses_is_popular_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_is_popular_idx ON public.courses USING btree (is_popular);


--
-- Name: courses_language_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_language_idx ON public.courses USING btree (language);


--
-- Name: courses_slug_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX courses_slug_unique ON public.courses USING btree (slug);


--
-- Name: courses_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX courses_status_idx ON public.courses USING btree (status);


--
-- Name: faculties_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX faculties_name_idx ON public.faculties USING btree (name);


--
-- Name: lesson_progress_enrollment_section_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lesson_progress_enrollment_section_idx ON public.lesson_progress USING btree (enrollment_id, section_id);


--
-- Name: lesson_progress_enrollment_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lesson_progress_enrollment_subject_idx ON public.lesson_progress USING btree (enrollment_id, subject_id);


--
-- Name: lesson_progress_user_last_watched_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lesson_progress_user_last_watched_idx ON public.lesson_progress USING btree (user_id, last_watched_at);


--
-- Name: lesson_progress_user_lesson_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lesson_progress_user_lesson_unique ON public.lesson_progress USING btree (user_id, lesson_id);


--
-- Name: material_completions_enrollment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX material_completions_enrollment_idx ON public.material_completions USING btree (enrollment_id);


--
-- Name: material_completions_user_enrollment_material_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX material_completions_user_enrollment_material_unique ON public.material_completions USING btree (user_id, enrollment_id, material_id);


--
-- Name: payment_orders_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_orders_course_idx ON public.payment_orders USING btree (course_id);


--
-- Name: payment_orders_order_number_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payment_orders_order_number_unique ON public.payment_orders USING btree (order_number);


--
-- Name: payment_orders_provider_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_orders_provider_order_idx ON public.payment_orders USING btree (provider_order_id);


--
-- Name: payment_orders_receipt_number_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payment_orders_receipt_number_unique ON public.payment_orders USING btree (receipt_number);


--
-- Name: payment_orders_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_orders_status_idx ON public.payment_orders USING btree (status);


--
-- Name: payment_orders_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_orders_user_idx ON public.payment_orders USING btree (user_id);


--
-- Name: practice_test_attempts_test_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_attempts_test_idx ON public.practice_test_attempts USING btree (test_id);


--
-- Name: practice_test_attempts_user_submitted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_attempts_user_submitted_idx ON public.practice_test_attempts USING btree (user_id, submitted_at);


--
-- Name: practice_test_attempts_user_test_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_attempts_user_test_idx ON public.practice_test_attempts USING btree (user_id, test_id);


--
-- Name: practice_test_bookmarks_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_bookmarks_user_idx ON public.practice_test_bookmarks USING btree (user_id);


--
-- Name: practice_test_bookmarks_user_question_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX practice_test_bookmarks_user_question_unique ON public.practice_test_bookmarks USING btree (user_id, question_id);


--
-- Name: practice_test_questions_section_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_questions_section_idx ON public.practice_test_questions USING btree (section_id);


--
-- Name: practice_test_questions_test_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_questions_test_idx ON public.practice_test_questions USING btree (test_id);


--
-- Name: practice_test_questions_test_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_questions_test_order_idx ON public.practice_test_questions USING btree (test_id, display_order);


--
-- Name: practice_test_sections_test_name_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX practice_test_sections_test_name_unique ON public.practice_test_sections USING btree (test_id, name) WHERE (deleted_at IS NULL);


--
-- Name: practice_test_sections_test_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_sections_test_order_idx ON public.practice_test_sections USING btree (test_id, display_order);


--
-- Name: practice_test_solved_questions_test_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_test_solved_questions_test_idx ON public.practice_test_solved_questions USING btree (test_id, display_order);


--
-- Name: practice_tests_slug_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX practice_tests_slug_unique ON public.practice_tests USING btree (slug);


--
-- Name: practice_tests_subject_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_tests_subject_idx ON public.practice_tests USING btree (subject);


--
-- Name: practice_tests_type_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_tests_type_status_idx ON public.practice_tests USING btree (type, status);


--
-- Name: practice_tests_year_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX practice_tests_year_idx ON public.practice_tests USING btree (year);


--
-- Name: user_referrals_referred_user_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX user_referrals_referred_user_unique ON public.user_referrals USING btree (referred_user_id);


--
-- Name: user_referrals_referrer_referred_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_referrals_referrer_referred_at_idx ON public.user_referrals USING btree (referrer_id, referred_at);


--
-- Name: users_auth_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_auth_id_idx ON public.users USING btree (auth_id);


--
-- Name: users_auth_id_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_auth_id_unique ON public.users USING btree (auth_id);


--
-- Name: users_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_role_idx ON public.auths USING btree (role);


--
-- Name: users_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_status_idx ON public.users USING btree (status);


--
-- Name: auth_rate_limits auth_rate_limits_auth_id_auths_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_rate_limits
    ADD CONSTRAINT auth_rate_limits_auth_id_auths_id_fkey FOREIGN KEY (auth_id) REFERENCES public.auths(id) ON DELETE CASCADE;


--
-- Name: batch_courses batch_courses_batch_id_batches_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batch_courses
    ADD CONSTRAINT batch_courses_batch_id_batches_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id) ON DELETE CASCADE;


--
-- Name: batch_courses batch_courses_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.batch_courses
    ADD CONSTRAINT batch_courses_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: coupons coupons_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_enrollments course_enrollments_OPU1zqTcCxzC_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT "course_enrollments_OPU1zqTcCxzC_fkey" FOREIGN KEY (last_watched_lesson_id) REFERENCES public.course_lessons(id) ON DELETE SET NULL;


--
-- Name: course_enrollments course_enrollments_batch_id_batches_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_batch_id_batches_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id) ON DELETE SET NULL;


--
-- Name: course_enrollments course_enrollments_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_enrollments course_enrollments_payment_order_id_payment_orders_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_payment_order_id_payment_orders_id_fkey FOREIGN KEY (payment_order_id) REFERENCES public.payment_orders(id) ON DELETE SET NULL;


--
-- Name: course_enrollments course_enrollments_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: course_faculties course_faculties_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_faculties
    ADD CONSTRAINT course_faculties_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_faculties course_faculties_faculty_id_faculties_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_faculties
    ADD CONSTRAINT course_faculties_faculty_id_faculties_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.faculties(id) ON DELETE CASCADE;


--
-- Name: course_lessons course_lessons_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_lessons
    ADD CONSTRAINT course_lessons_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_lessons course_lessons_faculty_id_faculties_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_lessons
    ADD CONSTRAINT course_lessons_faculty_id_faculties_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.faculties(id) ON DELETE SET NULL;


--
-- Name: course_lessons course_lessons_section_id_course_sections_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_lessons
    ADD CONSTRAINT course_lessons_section_id_course_sections_id_fkey FOREIGN KEY (section_id) REFERENCES public.course_sections(id) ON DELETE CASCADE;


--
-- Name: course_lessons course_lessons_subject_id_course_subjects_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_lessons
    ADD CONSTRAINT course_lessons_subject_id_course_subjects_id_fkey FOREIGN KEY (subject_id) REFERENCES public.course_subjects(id) ON DELETE CASCADE;


--
-- Name: course_materials course_materials_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_materials
    ADD CONSTRAINT course_materials_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_materials course_materials_lesson_id_course_lessons_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_materials
    ADD CONSTRAINT course_materials_lesson_id_course_lessons_id_fkey FOREIGN KEY (lesson_id) REFERENCES public.course_lessons(id) ON DELETE SET NULL;


--
-- Name: course_materials course_materials_section_id_course_sections_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_materials
    ADD CONSTRAINT course_materials_section_id_course_sections_id_fkey FOREIGN KEY (section_id) REFERENCES public.course_sections(id) ON DELETE SET NULL;


--
-- Name: course_materials course_materials_subject_id_course_subjects_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_materials
    ADD CONSTRAINT course_materials_subject_id_course_subjects_id_fkey FOREIGN KEY (subject_id) REFERENCES public.course_subjects(id) ON DELETE SET NULL;


--
-- Name: course_sections course_sections_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_sections
    ADD CONSTRAINT course_sections_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_sections course_sections_subject_id_course_subjects_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_sections
    ADD CONSTRAINT course_sections_subject_id_course_subjects_id_fkey FOREIGN KEY (subject_id) REFERENCES public.course_subjects(id) ON DELETE CASCADE;


--
-- Name: course_subjects course_subjects_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_subjects
    ADD CONSTRAINT course_subjects_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_subjects course_subjects_faculty_id_faculties_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_subjects
    ADD CONSTRAINT course_subjects_faculty_id_faculties_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.faculties(id) ON DELETE SET NULL;


--
-- Name: course_timetables course_timetables_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_timetables
    ADD CONSTRAINT course_timetables_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_timetables course_timetables_faculty_id_faculties_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_timetables
    ADD CONSTRAINT course_timetables_faculty_id_faculties_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.faculties(id) ON DELETE SET NULL;


--
-- Name: course_timetables course_timetables_subject_id_course_subjects_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_timetables
    ADD CONSTRAINT course_timetables_subject_id_course_subjects_id_fkey FOREIGN KEY (subject_id) REFERENCES public.course_subjects(id) ON DELETE SET NULL;


--
-- Name: lesson_progress lesson_progress_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: lesson_progress lesson_progress_enrollment_id_course_enrollments_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_enrollment_id_course_enrollments_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.course_enrollments(id) ON DELETE CASCADE;


--
-- Name: lesson_progress lesson_progress_lesson_id_course_lessons_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_lesson_id_course_lessons_id_fkey FOREIGN KEY (lesson_id) REFERENCES public.course_lessons(id) ON DELETE CASCADE;


--
-- Name: lesson_progress lesson_progress_section_id_course_sections_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_section_id_course_sections_id_fkey FOREIGN KEY (section_id) REFERENCES public.course_sections(id) ON DELETE CASCADE;


--
-- Name: lesson_progress lesson_progress_subject_id_course_subjects_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_subject_id_course_subjects_id_fkey FOREIGN KEY (subject_id) REFERENCES public.course_subjects(id) ON DELETE CASCADE;


--
-- Name: lesson_progress lesson_progress_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lesson_progress
    ADD CONSTRAINT lesson_progress_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: material_completions material_completions_enrollment_id_course_enrollments_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_completions
    ADD CONSTRAINT material_completions_enrollment_id_course_enrollments_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.course_enrollments(id) ON DELETE CASCADE;


--
-- Name: material_completions material_completions_material_id_course_materials_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_completions
    ADD CONSTRAINT material_completions_material_id_course_materials_id_fkey FOREIGN KEY (material_id) REFERENCES public.course_materials(id) ON DELETE CASCADE;


--
-- Name: material_completions material_completions_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material_completions
    ADD CONSTRAINT material_completions_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: payment_orders payment_orders_coupon_id_coupons_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_orders
    ADD CONSTRAINT payment_orders_coupon_id_coupons_id_fkey FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;


--
-- Name: payment_orders payment_orders_course_id_courses_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_orders
    ADD CONSTRAINT payment_orders_course_id_courses_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: payment_orders payment_orders_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_orders
    ADD CONSTRAINT payment_orders_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: practice_test_attempts practice_test_attempts_test_id_practice_tests_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_attempts
    ADD CONSTRAINT practice_test_attempts_test_id_practice_tests_id_fkey FOREIGN KEY (test_id) REFERENCES public.practice_tests(id) ON DELETE CASCADE;


--
-- Name: practice_test_attempts practice_test_attempts_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_attempts
    ADD CONSTRAINT practice_test_attempts_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: practice_test_bookmarks practice_test_bookmarks_g2fhLsAoMh3w_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_bookmarks
    ADD CONSTRAINT "practice_test_bookmarks_g2fhLsAoMh3w_fkey" FOREIGN KEY (question_id) REFERENCES public.practice_test_questions(id) ON DELETE CASCADE;


--
-- Name: practice_test_bookmarks practice_test_bookmarks_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_bookmarks
    ADD CONSTRAINT practice_test_bookmarks_user_id_users_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: practice_test_questions practice_test_questions_O4KcbkCMBgWe_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_questions
    ADD CONSTRAINT "practice_test_questions_O4KcbkCMBgWe_fkey" FOREIGN KEY (section_id) REFERENCES public.practice_test_sections(id) ON DELETE CASCADE;


--
-- Name: practice_test_questions practice_test_questions_test_id_practice_tests_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_questions
    ADD CONSTRAINT practice_test_questions_test_id_practice_tests_id_fkey FOREIGN KEY (test_id) REFERENCES public.practice_tests(id) ON DELETE CASCADE;


--
-- Name: practice_test_sections practice_test_sections_test_id_practice_tests_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_sections
    ADD CONSTRAINT practice_test_sections_test_id_practice_tests_id_fkey FOREIGN KEY (test_id) REFERENCES public.practice_tests(id) ON DELETE CASCADE;


--
-- Name: practice_test_solved_questions practice_test_solved_questions_test_id_practice_tests_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.practice_test_solved_questions
    ADD CONSTRAINT practice_test_solved_questions_test_id_practice_tests_id_fkey FOREIGN KEY (test_id) REFERENCES public.practice_tests(id) ON DELETE CASCADE;


--
-- Name: user_referrals user_referrals_referred_user_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_referrals
    ADD CONSTRAINT user_referrals_referred_user_id_users_id_fkey FOREIGN KEY (referred_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_referrals user_referrals_referrer_id_users_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_referrals
    ADD CONSTRAINT user_referrals_referrer_id_users_id_fkey FOREIGN KEY (referrer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: users users_auth_id_auths_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_auth_id_auths_id_fkey FOREIGN KEY (auth_id) REFERENCES public.auths(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict ZnjXtS0fu4doeeu7iNa4gHihaLbcYznbeOnSYyJVXicCtM34jhCwHSQQG7WivU5

