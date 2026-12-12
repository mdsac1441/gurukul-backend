import { Resend } from 'resend';
import { EmailOptions } from '../types';
import { MFX_RESEND_API_KEY } from '../constant';
import { randomUUIDv7 } from "bun"


export const emailWithResend = async (options: EmailOptions): Promise<void> => {
    const apiKey = MFX_RESEND_API_KEY;

    if (!apiKey)
        throw new Error('Resend Api key not found. Cannot send email. Aborting.')

    try {
        const resend = new Resend(apiKey);

        const msg: any = {
            from: options.from,
            to: options.to,
            subject: options.subject,
            html: options.html ? options.html : options.text,
            headers: {
                "X-Entity-Ref-ID": randomUUIDv7(),
            },
        };

        await resend.emails.send(msg);
    } catch (error) {
        console.log("email", error, __filename);
        throw error;
    }
}