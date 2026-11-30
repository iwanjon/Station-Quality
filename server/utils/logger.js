import winston from 'winston';

// Relative to the working directory: running from server/ writes to the repository root.
const LOG_FILE = '../app.log';

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) =>
    stack
      ? `${timestamp} [${level}] ${message}\n${stack}`
      : `${timestamp} [${level}] ${message}${Object.keys(meta).length ? ' ' + JSON.stringify(meta) : ''}`
  )
);

const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

const transports = (fileOptions = {}) => [
  new winston.transports.Console({ format: consoleFormat }),
  new winston.transports.File({ filename: LOG_FILE, format: fileFormat, ...fileOptions }),
];

const logger = winston.createLogger({
  level: 'info',
  transports: transports({ level: 'info' }),
  exceptionHandlers: transports(),
  rejectionHandlers: transports(),
  exitOnError: false,
});

export default logger;
