-- The curated topic list (V1): three pillars, each with sub-topics. Speakers pick up to 8 and may add free tags.
-- Add topics with a new migration; never rename an id (search filters and speaker_topics use it).
insert into public.topics (id, pillar, name, sort) values
  ('ai-adoption',          'ai', 'AI adoption and change', 10),
  ('ai-future-of-work',    'ai', 'The future of work with AI', 20),
  ('ai-productivity',      'ai', 'Focus and productivity with AI tools', 30),
  ('ai-strategy',          'ai', 'AI strategy for teams', 40),
  ('ai-engineering',       'ai', 'AI in engineering and product teams', 50),
  ('ai-responsible',       'ai', 'Responsible and ethical AI', 60),
  ('leading-change',       'leadership', 'Leading through change', 10),
  ('high-performance',     'leadership', 'Building high-performance teams', 20),
  ('resilience',           'leadership', 'Resilience and performance under pressure', 30),
  ('culture',              'leadership', 'Culture and trust', 40),
  ('decision-making',      'leadership', 'Decision-making under uncertainty', 50),
  ('coaching-feedback',    'leadership', 'Coaching and feedback', 60),
  ('distributed-teams',    'leadership', 'Leading hybrid and distributed teams', 70),
  ('growth-mindset',       'upskilling', 'Growth mindset', 10),
  ('career-reinvention',   'upskilling', 'Career reinvention', 20),
  ('learning-to-learn',    'upskilling', 'Learning how to learn', 30),
  ('communication',        'upskilling', 'Communication and storytelling', 40),
  ('data-literacy',        'upskilling', 'Data and AI literacy', 50),
  ('new-managers',         'upskilling', 'Skills for new managers', 60);
