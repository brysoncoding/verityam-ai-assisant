import { S3Client } from "@aws-sdk/client-s3";

const { ECHO_FILES_BUCKET, ECHO_FILES_REGION, ECHO_FILES_ENDPOINT, ECHO_FILES_ACCESS_KEY_ID, ECHO_FILES_SECRET_ACCESS_KEY } = process.env;

export const bucket = ECHO_FILES_BUCKET;
export const objectStorage = bucket && ECHO_FILES_REGION && ECHO_FILES_ACCESS_KEY_ID && ECHO_FILES_SECRET_ACCESS_KEY
  ? new S3Client({
      region: ECHO_FILES_REGION,
      endpoint: ECHO_FILES_ENDPOINT,
      forcePathStyle: Boolean(ECHO_FILES_ENDPOINT),
      credentials: { accessKeyId: ECHO_FILES_ACCESS_KEY_ID, secretAccessKey: ECHO_FILES_SECRET_ACCESS_KEY },
      maxAttempts: 2,
    })
  : null;
