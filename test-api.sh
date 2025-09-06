#!/bin/bash

echo "🧪 Testing K8s Social Media API"

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

print_info() {
    echo -e "${YELLOW}ℹ️  $1${NC}"
}

# Default to localhost, but allow override
BASE_URL=${1:-"http://localhost"}

print_info "Testing API endpoints at $BASE_URL"
echo ""

# Test 1: Register a user
print_info "Test 1: Registering a new user..."
REGISTER_RESPONSE=$(curl -s -X POST "$BASE_URL/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","email":"test@example.com","password":"password123"}')

if echo "$REGISTER_RESPONSE" | grep -q "token"; then
    print_success "User registration successful"
    TOKEN=$(echo "$REGISTER_RESPONSE" | grep -o '"token":"[^"]*"' | cut -d'"' -f4)
else
    print_error "User registration failed: $REGISTER_RESPONSE"
    exit 1
fi

# Test 2: Create a post
print_info "Test 2: Creating a post..."
POST_RESPONSE=$(curl -s -X POST "$BASE_URL/api/posts" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"Test Post","body":"This is a test post from the API test script"}')

if echo "$POST_RESPONSE" | grep -q "id"; then
    print_success "Post creation successful"
    POST_ID=$(echo "$POST_RESPONSE" | grep -o '"id":[0-9]*' | cut -d':' -f2)
else
    print_error "Post creation failed: $POST_RESPONSE"
    exit 1
fi

# Test 3: Get all posts
print_info "Test 3: Fetching all posts..."
POSTS_RESPONSE=$(curl -s "$BASE_URL/api/posts")

if echo "$POSTS_RESPONSE" | grep -q "Test Post"; then
    print_success "Posts retrieval successful"
else
    print_error "Posts retrieval failed: $POSTS_RESPONSE"
    exit 1
fi

# Test 4: Create a comment
print_info "Test 4: Creating a comment..."
COMMENT_RESPONSE=$(curl -s -X POST "$BASE_URL/api/comments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"text\":\"Great post!\",\"postId\":$POST_ID}")

if echo "$COMMENT_RESPONSE" | grep -q "id"; then
    print_success "Comment creation successful"
else
    print_error "Comment creation failed: $COMMENT_RESPONSE"
    exit 1
fi

# Test 5: Get comments for the post
print_info "Test 5: Fetching comments for the post..."
COMMENTS_RESPONSE=$(curl -s "$BASE_URL/api/comments?postId=$POST_ID")

if echo "$COMMENTS_RESPONSE" | grep -q "Great post!"; then
    print_success "Comments retrieval successful"
else
    print_error "Comments retrieval failed: $COMMENTS_RESPONSE"
    exit 1
fi

# Test 6: Verify token
print_info "Test 6: Verifying JWT token..."
VERIFY_RESPONSE=$(curl -s "$BASE_URL/api/auth/verify" \
  -H "Authorization: Bearer $TOKEN")

if echo "$VERIFY_RESPONSE" | grep -q "valid"; then
    print_success "Token verification successful"
else
    print_error "Token verification failed: $VERIFY_RESPONSE"
    exit 1
fi

echo ""
print_success "All API tests passed! 🎉"
print_info "The application is working correctly."