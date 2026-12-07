import { DataTypes } from 'sequelize';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

export const Settings = sequelize.define(
  'Settings',
  {
    id: uuidPk,
    key: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    value: { type: DataTypes.JSON, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  {
    tableName: 'settings',
    timestamps: false
  }
);

applyMongoCompat(Settings, ['value']);
