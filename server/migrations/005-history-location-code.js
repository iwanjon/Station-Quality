// The FDSN location code of a history row ("00", "10", or empty). Without it, two sensors on the
// same channel with the same start date and equipment were saved as one row.
const TABLE = 'stasiun_history';
const COLUMN = 'location_code';

const hasColumn = async (queryInterface) => COLUMN in (await queryInterface.describeTable(TABLE));

export async function up({ context: queryInterface, context: { sequelize } }) {
  if (await hasColumn(queryInterface)) return;
  // AFTER keeps the column next to `channel` for people reading the table.
  await sequelize.query(`ALTER TABLE \`${TABLE}\` ADD COLUMN \`${COLUMN}\` VARCHAR(8) NULL AFTER \`channel\``);
}

export async function down({ context: queryInterface }) {
  if (await hasColumn(queryInterface)) await queryInterface.removeColumn(TABLE, COLUMN);
}
