import { createPrivateKey, createPublicKey } from "node:crypto";
import { MFX_SECURE_KEYPAIR_PASSPHRASE } from '.';

export const pemToKeyObject = (pem: string) => {
    return pem.includes('PRIVATE KEY')
        ? 
        createPrivateKey({ key: pem,type: 'pkcs8', format: 'pem', passphrase: MFX_SECURE_KEYPAIR_PASSPHRASE })
        : 
        createPublicKey({ key: pem,type: 'pkcs1', format: 'pem' });

};