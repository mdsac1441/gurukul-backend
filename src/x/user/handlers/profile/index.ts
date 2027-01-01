import { Elysia } from 'elysia'
import { me } from './me'
import { uploadUserProfilePicture } from './upload'



const xProfile = new Elysia(
    {
        prefix: '/profile',
    }
)
    .use(me)
    .use(uploadUserProfilePicture)

export default xProfile