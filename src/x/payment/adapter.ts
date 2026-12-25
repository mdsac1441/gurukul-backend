import Elysia from 'elysia';
import { loadConfig } from '../../libs';
import xPaymentHandlers from './handlers';

const config = await loadConfig('payment');

export default config.service.enabled
  ? new Elysia()
  : xPaymentHandlers;
