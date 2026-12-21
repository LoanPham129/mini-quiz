CREATE TABLE questions (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	text TEXT NOT NULL,
	options TEXT NOT NULL,
	answer INTEGER NOT NULL,
	explanation TEXT NOT NULL
);

CREATE TABLE exams (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	question_ids TEXT NOT NULL,
	questions TEXT,
	created_at INTEGER NOT NULL,
	published_at INTEGER
);

CREATE TABLE submissions (
	id TEXT PRIMARY KEY,
	exam_id TEXT NOT NULL REFERENCES exams (id),
	name TEXT NOT NULL,
	answers TEXT NOT NULL,
	score INTEGER NOT NULL,
	total INTEGER NOT NULL,
	submitted_at INTEGER NOT NULL
);

CREATE INDEX submissions_by_exam ON submissions (exam_id, score DESC, submitted_at);

CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY,
	expires_at INTEGER NOT NULL
);

CREATE TABLE login_failures (
	ip TEXT NOT NULL,
	failed_at INTEGER NOT NULL
);

CREATE INDEX login_failures_by_ip ON login_failures (ip, failed_at);
