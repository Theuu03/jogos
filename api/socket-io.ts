import { createServer } from 'node:http'
import { attachLobby, createPool } from '../backend.js'

const server = createServer((_, res) => res.writeHead(404).end())
attachLobby(server, createPool())
export default server
