// Sensor names from the SLMON file (broadband and accelerometer). history_app's
// update_slmon_digitizer.py already read them, but there was no column to keep them in.
const TABLE = 'stasiun';
const COLUMNS = ['sensor_broadband', 'sensor_accelerometer'];

export async function up({ context: queryInterface, context: { sequelize } }) {
  const existing = await queryInterface.describeTable(TABLE);
  let after = 'digitizer_komunikasi';
  for (const column of COLUMNS) {
    if (!(column in existing)) {
      // AFTER keeps them next to the digitizer for people reading the table.
      await sequelize.query(`ALTER TABLE \`${TABLE}\` ADD COLUMN \`${column}\` VARCHAR(255) NULL AFTER \`${after}\``);
    }
    after = column;
  }
}

export async function down({ context: queryInterface }) {
  const existing = await queryInterface.describeTable(TABLE);
  for (const column of COLUMNS) {
    if (column in existing) await queryInterface.removeColumn(TABLE, column);
  }
}
