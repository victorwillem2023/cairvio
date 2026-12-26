-- Where the game starts.

function love.load()
  love.graphics.setBackgroundColor(0.08, 0.08, 0.1)
end

function love.draw()
  love.graphics.printf("{{name}}", 0, love.graphics.getHeight() / 2 - 8, love.graphics.getWidth(), "center")
end
