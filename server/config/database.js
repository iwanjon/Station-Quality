// The ORM connection (Sequelize over mysql2). Models live in ../models.
import { Sequelize } from 'sequelize';
import { DATABASE } from './env.js';

/** The process time zone as `+07:00`. */
const localUtcOffset = () => {
  const minutes = -new Date().getTimezoneOffset();
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  return `${minutes < 0 ? '-' : '+'}${pad(Math.abs(minutes) / 60)}:${pad(Math.abs(minutes) % 60)}`;
};

export const sequelize = new Sequelize(DATABASE.name, DATABASE.user, DATABASE.password, {
  host: DATABASE.host,
  port: DATABASE.port,
  dialect: 'mysql',
  // DATETIME values hold local time. Read them that way and leave the session time zone to the
  // database server, so CURRENT_TIMESTAMP keeps its meaning.
  timezone: localUtcOffset(),
  keepDefaultTimezone: true,
  logging: DATABASE.logging ? console.log : false,
  dialectOptions: {
    // An UPDATE must report matched rows, not changed rows: saving unchanged values is not "not found".
    flags: '+FOUND_ROWS',
  },
  // Keep idle connections for a minute, as the previous mysql2 pool did, to avoid reconnecting.
  pool: { max: 10, min: 0, idle: 60000 },
  define: {
    timestamps: false, // the database maintains its own timestamp columns
    freezeTableName: true,
  },
});

export default sequelize;
