import Elysia from 'elysia';
import { loadConfig } from '../../libs';
import xTransactionHandlers from './handlers';

const config = await loadConfig('transaction');

export default config.service.enabled
  ? new Elysia()  
  : xTransactionHandlers;