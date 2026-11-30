import { handleSimulate } from '../src/ai/server'
import { vercel } from './_adapter'

export default vercel(handleSimulate)
