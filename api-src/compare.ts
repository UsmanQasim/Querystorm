import { handleCompare } from '../src/ai/server'
import { vercel } from './_adapter'

export default vercel(handleCompare)
