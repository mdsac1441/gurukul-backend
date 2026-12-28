import { Elysia } from "elysia";
import xStudentLiveHandlers from "../student/handlers";
import xFacultyLiveHandlers from "../faculty/handlers";

const xLiveHandlers = new Elysia().use(xStudentLiveHandlers).use(xFacultyLiveHandlers);

export default xLiveHandlers;
