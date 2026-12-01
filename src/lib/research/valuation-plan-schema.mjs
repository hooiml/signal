import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readValuationPlanProvisioning() {
    const schema = await readFile(join(process.cwd(), 'schema.sql'), 'utf8');
    const match = schema.match(/^-- BEGIN VALUATION PLAN PROVISIONING\r?\n([\s\S]*?)^-- END VALUATION PLAN PROVISIONING$/m);
    if (!match?.[1]) throw new Error('Valuation plan provisioning is missing from schema.sql.');
    return match[1].trim();
}
