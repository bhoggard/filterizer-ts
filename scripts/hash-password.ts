import {createInterface} from 'node:readline/promises'
import {hashPassword} from '../src/lib/auth'

const rl = createInterface({input: process.stdin, output: process.stderr})
const password = await rl.question('Password: ')
rl.close()
if (!password) {
  console.error('No password given.')
  process.exit(1)
}
console.log(await hashPassword(password))
