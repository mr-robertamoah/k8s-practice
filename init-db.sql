-- Create multiple databases for different services
CREATE DATABASE authdb;
CREATE DATABASE commentsdb;

-- Grant permissions
GRANT ALL PRIVILEGES ON DATABASE authdb TO postgres;
GRANT ALL PRIVILEGES ON DATABASE commentsdb TO postgres;
GRANT ALL PRIVILEGES ON DATABASE postsdb TO postgres;