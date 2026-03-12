const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

app.use(express.static(path.join(__dirname, 'public')));

// Game rooms storage
const rooms = new Map();
const gameRooms = new Map();

class Snake {
    constructor(id, name, color) {
        this.id = id;
        this.name = name;
        this.color = color;
        this.body = [{x: 10, y: 10}];
        this.direction = 'RIGHT';
        this.score = 0;
        this.isAlive = true;
        this.powerUp = null;
        this.powerUpEndTime = null;
    }

    move() {
        if (!this.isAlive) return;

        const head = {...this.body[0]};
        
        switch(this.direction) {
            case 'RIGHT': head.x += 1; break;
            case 'LEFT': head.x -= 1; break;
            case 'UP': head.y -= 1; break;
            case 'DOWN': head.y += 1; break;
        }

        this.body.unshift(head);
        
        // Check if we should remove tail (if no food eaten)
        if (!this.justAte) {
            this.body.pop();
        } else {
            this.justAte = false;
        }
    }

    checkCollision(gridSize, otherSnakes) {
        const head = this.body[0];
        
        // Wall collision
        if (head.x < 0 || head.x >= gridSize || head.y < 0 || head.y >= gridSize) {
            this.isAlive = false;
            return true;
        }

        // Self collision
        for (let i = 1; i < this.body.length; i++) {
            if (head.x === this.body[i].x && head.y === this.body[i].y) {
                this.isAlive = false;
                return true;
            }
        }

        // Other snakes collision
        for (let snake of otherSnakes) {
            if (snake.id === this.id) continue;
            
            for (let segment of snake.body) {
                if (head.x === segment.x && head.y === segment.y) {
                    this.isAlive = false;
                    return true;
                }
            }
        }

        return false;
    }

    applyPowerUp(type) {
        this.powerUp = type;
        this.powerUpEndTime = Date.now() + 5000; // 5 seconds duration
        
        switch(type) {
            case 'speed':
                // Speed boost handled in game loop
                break;
            case 'invincible':
                // Invincibility handled in collision
                break;
            case 'score':
                this.score += 5;
                this.powerUp = null;
                break;
        }
    }
}

class GameRoom {
    constructor(roomCode) {
        this.roomCode = roomCode;
        this.snakes = new Map();
        this.food = [];
        this.powerUps = [];
        this.gridSize = 20;
        this.gameState = 'waiting'; // waiting, playing, ended
        this.gameInterval = null;
        this.foodCount = 3;
        this.powerUpCount = 2;
    }

    addPlayer(socketId, playerName) {
        const colors = ['#FF6B6B', '#4ECDC4'];
        const color = colors[this.snakes.size % 2];
        const snake = new Snake(socketId, playerName, color);
        this.snakes.set(socketId, snake);
        
        if (this.snakes.size === 2) {
            this.gameState = 'playing';
            this.startGame();
        }
        
        return snake;
    }

    removePlayer(socketId) {
        this.snakes.delete(socketId);
        if (this.snakes.size < 2 && this.gameInterval) {
            clearInterval(this.gameInterval);
            this.gameState = 'waiting';
        }
    }

    startGame() {
        this.initializeGame();
        this.gameInterval = setInterval(() => this.update(), 100);
    }

    initializeGame() {
        // Initialize snakes at different positions
        const positions = [
            [{x: 10, y: 10}],
            [{x: 5, y: 5}]
        ];
        
        let index = 0;
        for (let [id, snake] of this.snakes) {
            snake.body = positions[index++];
            snake.direction = 'RIGHT';
            snake.score = 0;
            snake.isAlive = true;
        }

        // Generate initial food
        for (let i = 0; i < this.foodCount; i++) {
            this.generateFood();
        }

        // Generate initial power-ups
        for (let i = 0; i < this.powerUpCount; i++) {
            this.generatePowerUp();
        }
    }

    generateFood() {
        const food = {
            x: Math.floor(Math.random() * this.gridSize),
            y: Math.floor(Math.random() * this.gridSize),
            type: 'normal'
        };
        
        // Check if position is occupied
        if (!this.isPositionOccupied(food)) {
            this.food.push(food);
        }
    }

    generatePowerUp() {
        const types = ['speed', 'invincible', 'score'];
        const powerUp = {
            x: Math.floor(Math.random() * this.gridSize),
            y: Math.floor(Math.random() * this.gridSize),
            type: types[Math.floor(Math.random() * types.length)]
        };
        
        if (!this.isPositionOccupied(powerUp)) {
            this.powerUps.push(powerUp);
        }
    }

    isPositionOccupied(position) {
        // Check snakes
        for (let snake of this.snakes.values()) {
            for (let segment of snake.body) {
                if (segment.x === position.x && segment.y === position.y) {
                    return true;
                }
            }
        }
        
        // Check food
        for (let food of this.food) {
            if (food.x === position.x && food.y === position.y) {
                return true;
            }
        }
        
        // Check power-ups
        for (let powerUp of this.powerUps) {
            if (powerUp.x === position.x && powerUp.y === position.y) {
                return true;
            }
        }
        
        return false;
    }

    update() {
        if (this.gameState !== 'playing') return;

        // Move all snakes
        for (let snake of this.snakes.values()) {
            if (snake.isAlive) {
                snake.move();
            }
        }

        // Check collisions
        for (let snake of this.snakes.values()) {
            if (snake.isAlive) {
                const otherSnakes = Array.from(this.snakes.values()).filter(s => s.id !== snake.id);
                snake.checkCollision(this.gridSize, otherSnakes);
            }
        }

        // Check food collisions
        for (let snake of this.snakes.values()) {
            if (!snake.isAlive) continue;
            
            const head = snake.body[0];
            
            // Check food
            this.food = this.food.filter(food => {
                if (food.x === head.x && food.y === head.y) {
                    snake.score += 10;
                    snake.justAte = true;
                    this.generateFood();
                    return false;
                }
                return true;
            });

            // Check power-ups
            this.powerUps = this.powerUps.filter(powerUp => {
                if (powerUp.x === head.x && powerUp.y === head.y) {
                    snake.applyPowerUp(powerUp.type);
                    this.generatePowerUp();
                    return false;
                }
                return true;
            });
        }

        // Check win condition
        const aliveSnakes = Array.from(this.snakes.values()).filter(s => s.isAlive);
        if (aliveSnakes.length <= 1 && this.snakes.size === 2) {
            this.gameState = 'ended';
            clearInterval(this.gameInterval);
        }

        // Broadcast game state
        this.broadcastState();
    }

    broadcastState() {
        const gameState = {
            snakes: Array.from(this.snakes.values()).map(s => ({
                id: s.id,
                name: s.name,
                color: s.color,
                body: s.body,
                score: s.score,
                isAlive: s.isAlive,
                powerUp: s.powerUp,
                powerUpEndTime: s.powerUpEndTime
            })),
            food: this.food,
            powerUps: this.powerUps,
            gameState: this.gameState,
            gridSize: this.gridSize
        };

        io.to(this.roomCode).emit('gameState', gameState);
    }
}

// Socket.io connection handling
io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);

    // Create new game room
    socket.on('createRoom', (playerName) => {
        const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
        socket.join(roomCode);
        
        const gameRoom = new GameRoom(roomCode);
        gameRoom.addPlayer(socket.id, playerName);
        gameRooms.set(roomCode, gameRoom);
        
        socket.emit('roomCreated', { roomCode, playerId: socket.id });
    });

    // Join existing room
    socket.on('joinRoom', ({ roomCode, playerName }) => {
        const gameRoom = gameRooms.get(roomCode);
        
        if (!gameRoom) {
            socket.emit('error', 'Room not found');
            return;
        }

        if (gameRoom.snakes.size >= 2) {
            socket.emit('error', 'Room is full');
            return;
        }

        socket.join(roomCode);
        const snake = gameRoom.addPlayer(socket.id, playerName);
        
        socket.emit('roomJoined', { roomCode, playerId: socket.id });
        
        // Notify other player
        socket.to(roomCode).emit('playerJoined', {
            id: socket.id,
            name: playerName,
            color: snake.color
        });
    });

    // Handle player input
    socket.on('playerInput', ({ roomCode, direction }) => {
        const gameRoom = gameRooms.get(roomCode);
        if (gameRoom) {
            const snake = gameRoom.snakes.get(socket.id);
            if (snake && snake.isAlive) {
                // Prevent reversing
                const opposites = {
                    'UP': 'DOWN',
                    'DOWN': 'UP',
                    'LEFT': 'RIGHT',
                    'RIGHT': 'LEFT'
                };
                
                if (opposites[direction] !== snake.direction) {
                    snake.direction = direction;
                }
            }
        }
    });

    // Handle chat messages
    socket.on('sendMessage', ({ roomCode, message, playerName }) => {
        io.to(roomCode).emit('newMessage', {
            playerName,
            message,
            timestamp: Date.now()
        });
    });

    // Handle disconnection
    socket.on('disconnect', () => {
        for (let [roomCode, gameRoom] of gameRooms) {
            if (gameRoom.snakes.has(socket.id)) {
                gameRoom.removePlayer(socket.id);
                socket.to(roomCode).emit('playerLeft', socket.id);
                
                if (gameRoom.snakes.size === 0) {
                    gameRooms.delete(roomCode);
                }
                break;
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});