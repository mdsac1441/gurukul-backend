import Elysia from 'elysia';
import { loadConfig } from '../../libs';
import xCourseHandlers from './handlers';

const config = await loadConfig('course');

export default config.service.enabled
  ? new Elysia()
  : xCourseHandlers;
