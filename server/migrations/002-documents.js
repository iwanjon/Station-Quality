// Station documents (old SQL file 012). Databases built before it lack the table, which made the
// document endpoints answer 500.
import { DataTypes as T, literal } from 'sequelize';

const exists = async (queryInterface) =>
  (await queryInterface.showAllTables()).some((name) => String(name.tableName ?? name).toLowerCase() === 'documents');

export async function up({ context: queryInterface }) {
  if (await exists(queryInterface)) return;

  await queryInterface.createTable('documents', {
    document_id: { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
    stasiun_id: { type: T.INTEGER, allowNull: false },
    file_name: { type: T.STRING(255), allowNull: false },
    description: T.TEXT,
    file_path: { type: T.STRING(500), allowNull: false },
    uploaded_at: { type: T.DATE, allowNull: false, defaultValue: literal('CURRENT_TIMESTAMP') },
  });
  // One file name per station; concurrent uploads rely on this to pick distinct names.
  await queryInterface.addIndex('documents', ['stasiun_id', 'file_name'], {
    unique: true, name: 'uq_documents_stasiun_file_name',
  });
  await queryInterface.addIndex('documents', ['stasiun_id'], { name: 'idx_documents_stasiun_id' });
  await queryInterface.addConstraint('documents', {
    type: 'foreign key',
    fields: ['stasiun_id'],
    name: 'fk_documents_stasiun',
    references: { table: 'stasiun', field: 'stasiun_id' },
    onDelete: 'CASCADE',
    onUpdate: 'CASCADE',
  });
}

/** Removes the table and its rows. Files under storage/documents stay on disk. */
export async function down({ context: queryInterface }) {
  await queryInterface.dropTable('documents');
}
