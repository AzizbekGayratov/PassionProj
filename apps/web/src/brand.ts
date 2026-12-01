// The only place the web app reads the project name from.
// To rename the project, edit /brand.config.json at the repo root.
import brandConfig from '../../../brand.config.json'

export const brand: { name: string; shortName: string } = brandConfig
