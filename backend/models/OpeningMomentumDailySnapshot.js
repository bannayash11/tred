import { DataTypes } from 'sequelize';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

export const OpeningMomentumDailySnapshot = sequelize.define(
  'OpeningMomentumDailySnapshot',
  {
    id: uuidPk,
    sessionDate: { type: DataTypes.STRING(10), allowNull: false, unique: true },
    frozenAt: { type: DataTypes.DATE, allowNull: true },
    freezeTime: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '09:20' },
    topCount: { type: DataTypes.INTEGER, allowNull: true },
    minRvol: { type: DataTypes.FLOAT, allowNull: true },
    breakoutOnly: { type: DataTypes.BOOLEAN, allowNull: true },
    gainers: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    losers: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    breadth: { type: DataTypes.JSON, allowNull: true },
    stats: { type: DataTypes.JSON, allowNull: true },
    source: {
      type: DataTypes.ENUM('auto_eod', 'admin'),
      allowNull: false,
      defaultValue: 'auto_eod'
    },
    savedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
  },
  {
    tableName: 'opening_momentum_daily_snapshots',
    timestamps: true
  }
);

applyMongoCompat(OpeningMomentumDailySnapshot, ['gainers', 'losers', 'breadth', 'stats']);
