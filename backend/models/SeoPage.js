import { DataTypes } from 'sequelize';
import { sequelize } from '../utils/sequelize.js';
import { applyMongoCompat, uuidPk } from './_modelHelpers.js';

export const SeoPage = sequelize.define(
  'SeoPage',
  {
    id: uuidPk,
    pageKey: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    path: { type: DataTypes.STRING(512), allowNull: false },
    pageName: { type: DataTypes.STRING(255), allowNull: false },
    metaTitle: { type: DataTypes.STRING(512), allowNull: false, defaultValue: '' },
    metaDescription: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
    metaKeywords: { type: DataTypes.STRING(512), allowNull: false, defaultValue: '' },
    ogTitle: { type: DataTypes.STRING(512), allowNull: false, defaultValue: '' },
    ogDescription: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
    ogImage: { type: DataTypes.STRING(1024), allowNull: false, defaultValue: '' },
    canonicalUrl: { type: DataTypes.STRING(1024), allowNull: false, defaultValue: '' },
    robots: { type: DataTypes.STRING(128), allowNull: false, defaultValue: 'index, follow' },
    schemaMarkup: { type: DataTypes.TEXT('long'), allowNull: false, defaultValue: '' },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
  },
  {
    tableName: 'seo_pages',
    timestamps: true
  }
);

applyMongoCompat(SeoPage);
