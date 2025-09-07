import React, { useState, useEffect } from 'react';

function App() {
  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [comments, setComments] = useState([]);
  const [selectedPost, setSelectedPost] = useState(null);
  const [showLogin, setShowLogin] = useState(true);
  const [formData, setFormData] = useState({ username: '', email: '', password: '' });
  const [postForm, setPostForm] = useState({ title: '', body: '' });
  const [commentText, setCommentText] = useState('');

  const token = localStorage.getItem('token');

  useEffect(() => {
    if (token) {
      fetch('/api/auth/verify', {
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(r => r.json())
      .then(data => {
        if (data.valid) {
          setUser(data.user);
          loadPosts();
          loadComments();
        } else {
          localStorage.removeItem('token');
        }
      })
      .catch(() => localStorage.removeItem('token'));
    }
  }, [token]);

  const loadPosts = () => {
    fetch('/api/posts')
      .then(r => r.json())
      .then(setPosts)
      .catch(console.error);
  };

  const loadComments = (postId = null) => {
    const url = postId ? `/api/comments?postId=${postId}` : '/api/comments';
    fetch(url)
      .then(r => r.json())
      .then(setComments)
      .catch(console.error);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    const endpoint = showLogin ? '/api/auth/login' : '/api/auth/register';
    const body = showLogin 
      ? { username: formData.username, password: formData.password }
      : formData;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      
      const data = await response.json();
      
      if (response.ok) {
        localStorage.setItem('token', data.token);
        setUser(data.user);
        loadPosts();
        loadComments();
      } else {
        alert(data.error);
      }
    } catch (error) {
      alert('Authentication failed');
    }
  };

  const createPost = async (e) => {
    e.preventDefault();
    try {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(postForm)
      });
      
      if (response.ok) {
        setPostForm({ title: '', body: '' });
        loadPosts();
      }
    } catch (error) {
      alert('Failed to create post');
    }
  };

  const createComment = async (e) => {
    e.preventDefault();
    if (!selectedPost) return;
    
    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ text: commentText, postId: selectedPost.id })
      });
      
      if (response.ok) {
        setCommentText('');
        loadComments(selectedPost.id);
      }
    } catch (error) {
      alert('Failed to create comment');
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setPosts([]);
    setComments([]);
    setSelectedPost(null);
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">🚀 K8s Social</h1>
            <p className="text-gray-600">Microservices on Kubernetes</p>
          </div>
          
          <form onSubmit={handleAuth} className="space-y-4">
            <h2 className="text-xl font-semibold text-center mb-4">
              {showLogin ? 'Welcome Back' : 'Create Account'}
            </h2>
            
            <input
              type="text"
              placeholder="Username"
              value={formData.username}
              onChange={(e) => setFormData({...formData, username: e.target.value})}
              required
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            
            {!showLogin && (
              <input
                type="email"
                placeholder="Email"
                value={formData.email}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                required
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            )}
            
            <input
              type="password"
              placeholder="Password"
              value={formData.password}
              onChange={(e) => setFormData({...formData, password: e.target.value})}
              required
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            
            <button 
              type="submit" 
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-lg transition-colors"
            >
              {showLogin ? 'Sign In' : 'Create Account'}
            </button>
            
            <p className="text-center text-gray-600">
              {showLogin ? "Don't have an account? " : "Already have an account? "}
              <button 
                type="button" 
                onClick={() => setShowLogin(!showLogin)} 
                className="text-blue-600 hover:text-blue-700 font-medium"
              >
                {showLogin ? 'Sign Up' : 'Sign In'}
              </button>
            </p>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900">🚀 K8s Social</h1>
          <div className="flex items-center space-x-4">
            <span className="text-gray-700">Welcome, <span className="font-semibold">{user.username}</span>!</span>
            <button 
              onClick={logout} 
              className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg transition-colors"
            >
              Logout
            </button>
          </div>
        </div>
      </header>
      
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-6">
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-xl font-semibold mb-4">✍️ Create Post</h2>
              <form onSubmit={createPost} className="space-y-4">
                <input
                  type="text"
                  placeholder="What's your post about?"
                  value={postForm.title}
                  onChange={(e) => setPostForm({...postForm, title: e.target.value})}
                  required
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <textarea
                  placeholder="Share your thoughts..."
                  value={postForm.body}
                  onChange={(e) => setPostForm({...postForm, body: e.target.value})}
                  required
                  rows={4}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                />
                <button 
                  type="submit" 
                  className="bg-green-600 hover:bg-green-700 text-white font-semibold px-6 py-2 rounded-lg transition-colors"
                >
                  Publish Post
                </button>
              </form>
            </div>
            
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-xl font-semibold mb-4">📝 Recent Posts</h2>
              <div className="space-y-4">
                {posts.map(post => (
                  <div 
                    key={post.id} 
                    className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                      selectedPost?.id === post.id 
                        ? 'border-blue-500 bg-blue-50' 
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                    onClick={() => { setSelectedPost(post); loadComments(post.id); }}
                  >
                    <h3 className="font-semibold text-gray-900 mb-2">{post.title}</h3>
                    <p className="text-gray-700 mb-3">{post.body}</p>
                    <div className="flex justify-between items-center text-sm text-gray-500">
                      <span>By <span className="font-medium">{post.username}</span></span>
                      <span>{new Date(post.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          
          <div>
            {selectedPost ? (
              <div className="bg-white rounded-lg shadow-md p-6">
                <h2 className="text-xl font-semibold mb-4">💬 Comments</h2>
                <div className="mb-4 p-4 bg-gray-50 rounded-lg">
                  <h3 className="font-semibold text-gray-900">{selectedPost.title}</h3>
                  <p className="text-gray-700 text-sm mt-1">{selectedPost.body}</p>
                </div>
                
                <form onSubmit={createComment} className="mb-6">
                  <textarea
                    placeholder="Add your comment..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    required
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none mb-3"
                  />
                  <button 
                    type="submit" 
                    className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg transition-colors"
                  >
                    Add Comment
                  </button>
                </form>
                
                <div className="space-y-3">
                  {comments.map(comment => (
                    <div key={comment.id} className="p-4 bg-gray-50 rounded-lg">
                      <p className="text-gray-800 mb-2">{comment.text}</p>
                      <div className="text-xs text-gray-500">
                        <span className="font-medium">{comment.username}</span> • {new Date(comment.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow-md p-6 text-center">
                <div className="text-gray-400 mb-4">
                  <svg className="w-16 h-16 mx-auto" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" />
                  </svg>
                </div>
                <h3 className="text-lg font-medium text-gray-900 mb-2">Select a Post</h3>
                <p className="text-gray-600">Click on any post to view and add comments</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;