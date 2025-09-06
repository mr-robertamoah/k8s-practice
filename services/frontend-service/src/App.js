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
      <div style={{ padding: 20, maxWidth: 400, margin: '0 auto' }}>
        <h1>📦 K8s Social App</h1>
        <form onSubmit={handleAuth}>
          <h2>{showLogin ? 'Login' : 'Register'}</h2>
          <input
            type="text"
            placeholder="Username"
            value={formData.username}
            onChange={(e) => setFormData({...formData, username: e.target.value})}
            required
            style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
          />
          {!showLogin && (
            <input
              type="email"
              placeholder="Email"
              value={formData.email}
              onChange={(e) => setFormData({...formData, email: e.target.value})}
              required
              style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
            />
          )}
          <input
            type="password"
            placeholder="Password"
            value={formData.password}
            onChange={(e) => setFormData({...formData, password: e.target.value})}
            required
            style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
          />
          <button type="submit" style={{ padding: '10px 20px', margin: '10px 0' }}>
            {showLogin ? 'Login' : 'Register'}
          </button>
          <p>
            {showLogin ? "Don't have an account? " : "Already have an account? "}
            <button type="button" onClick={() => setShowLogin(!showLogin)} style={{ background: 'none', border: 'none', color: 'blue', cursor: 'pointer' }}>
              {showLogin ? 'Register' : 'Login'}
            </button>
          </p>
        </form>
      </div>
    );
  }

  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>📦 K8s Social App</h1>
        <div>
          Welcome, {user.username}!
          <button onClick={logout} style={{ marginLeft: 10, padding: '5px 10px' }}>Logout</button>
        </div>
      </div>
      
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div>
          <h2>Create Post</h2>
          <form onSubmit={createPost}>
            <input
              type="text"
              placeholder="Post title"
              value={postForm.title}
              onChange={(e) => setPostForm({...postForm, title: e.target.value})}
              required
              style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
            />
            <textarea
              placeholder="Post content"
              value={postForm.body}
              onChange={(e) => setPostForm({...postForm, body: e.target.value})}
              required
              rows={4}
              style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
            />
            <button type="submit" style={{ padding: '8px 16px' }}>Create Post</button>
          </form>
          
          <h2>Posts</h2>
          <div>
            {posts.map(post => (
              <div key={post.id} style={{ border: '1px solid #ccc', margin: '10px 0', padding: '10px', cursor: 'pointer', backgroundColor: selectedPost?.id === post.id ? '#f0f0f0' : 'white' }}
                   onClick={() => { setSelectedPost(post); loadComments(post.id); }}>
                <h3>{post.title}</h3>
                <p>{post.body}</p>
                <small>By {post.username} on {new Date(post.created_at).toLocaleDateString()}</small>
              </div>
            ))}
          </div>
        </div>
        
        <div>
          {selectedPost && (
            <>
              <h2>Comments for "{selectedPost.title}"</h2>
              <form onSubmit={createComment}>
                <textarea
                  placeholder="Add a comment..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  required
                  rows={3}
                  style={{ display: 'block', width: '100%', margin: '10px 0', padding: '8px' }}
                />
                <button type="submit" style={{ padding: '8px 16px' }}>Add Comment</button>
              </form>
              
              <div>
                {comments.map(comment => (
                  <div key={comment.id} style={{ border: '1px solid #eee', margin: '10px 0', padding: '10px' }}>
                    <p>{comment.text}</p>
                    <small>By {comment.username} on {new Date(comment.created_at).toLocaleDateString()}</small>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
