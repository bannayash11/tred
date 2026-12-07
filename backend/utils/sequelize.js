import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const {
  MYSQL_HOST = '127.0.0.1',
  MYSQL_PORT = '3306',
  MYSQL_DATABASE = 'tradrift',
  MYSQL_USER = 'root',
  MYSQL_PASSWORD = '',
  MYSQL_SSL = ''
} = process.env;

export const sequelize = new Sequelize(MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD, {
  host: MYSQL_HOST,
  port: Number(MYSQL_PORT) || 3306,
  dialect: 'mysql',
  logging: process.env.SQL_LOG === '1' ? console.log : false,
  dialectOptions:
    MYSQL_SSL === '1' || MYSQL_SSL === 'true'
      ? { ssl: { require: true, rejectUnauthorized: false } }
      : {},
  define: {
    underscored: false,
    freezeTableName: true
  },
  pool: {
    max: 10,
    min: 0,
    acquire: 30000,
    idle: 10000
  }
});

let dbReady = false;

export function setDbReady(ready) {
  dbReady = Boolean(ready);
}

export function isSequelizeReady() {
  return dbReady;
}
