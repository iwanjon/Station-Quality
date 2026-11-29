// Column helpers shared by the models.
//
// Models describe how the application reads and writes a table. Defaults, constraints and indexes
// belong to the migrations, so no `defaultValue` or `allowNull` is repeated here: the database
// applies them, and its errors reach the callers unchanged.
import { DataTypes } from 'sequelize';

export const id = (type = DataTypes.INTEGER) => ({ type, primaryKey: true, autoIncrement: true });

/**
 * A DATETIME column that is written as text, for example "2024-03-15".
 * Declared as DataTypes.DATE, Sequelize would turn the text into a JavaScript Date first and read a
 * date without a time as midnight UTC, storing it hours late. As text, MySQL parses it.
 * Reading still returns a Date.
 */
export const dateTimeText = () => ({ type: DataTypes.STRING, databaseType: 'DATETIME' });
