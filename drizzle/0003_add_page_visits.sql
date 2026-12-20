CREATE TABLE IF NOT EXISTS page_visits (
  day date NOT NULL,
  visitor text NOT NULL,
  views integer NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor)
);
