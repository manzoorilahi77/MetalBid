import React from 'react';
import { Clock, MapPin, Building2, ChevronRight, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { asset } from '../utils/asset';

export const AuctionCard = ({ auction, isLive = false }) => {
  const navigate = useNavigate();
  const goToDetail = () => navigate(`/catalogue/${auction.catalogueId}`);

  return (
    <motion.div
      className="auction-card premium-small-card"
      onClick={goToDetail}
      whileHover={{ y: -6, boxShadow: '0 16px 32px -8px rgba(228, 87, 46, 0.2)' }}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, ease: "easeOut" }}
    >
      <div className="auction-card-image-wrap">
        <img src={auction.img || asset('/hero.jpg')} alt={auction.material} className="auction-card-bg-img" />
        <div className="auction-card-img-overlay"></div>
        
        {isLive ? (
          <div className="live-badge-glass">
            <span className="live-dot pulse"></span>
            LIVE NOW
          </div>
        ) : (
          <div className="upcoming-badge-glass">
            <span className="upcoming-dot"></span>
            UPCOMING
          </div>
        )}
        
        <div className="auction-time-glass">
          <Clock size={12} /> 
          {isLive ? 'Ends in 02:45:10' : 'Starts in 2 Days'}
        </div>
      </div>
      
      <div className="auction-card-content">
        <div className="auction-meta">
          <span className="auction-id">{auction.id}</span>
          <span className="auction-qty">{auction.qty}</span>
        </div>
        
        {/* The title is the keyboard and screen-reader way in. The whole card stays
            clickable for the mouse, but a card that is itself a button cannot
            also hold the links below it (nested interactive controls). */}
        <h3 className="auction-title">
          <Link to={`/catalogue/${auction.catalogueId}`} className="auction-title-link" onClick={(e) => e.stopPropagation()}>
            {auction.material}
          </Link>
        </h3>
        
        <div className="auction-details-grid">
          <div className="detail-item">
            <Building2 size={12} className="text-primary" />
            <span>{auction.seller || 'Verified Seller'}</span>
          </div>
          <div className="detail-item">
            <MapPin size={12} className="text-primary" />
            <span>{auction.location || 'Pan India'}</span>
          </div>
        </div>

        <div className="auction-price-row">
          <div className="price-block">
            <span className="price-label">{isLive ? 'Current Bid' : 'Starting Price'}</span>
            <Link to="/pricing" className="price-locked" title="Subscribe to view pricing" onClick={(e) => e.stopPropagation()}>
              <Lock size={11} /> Subscribers only
            </Link>
          </div>
          <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
            <Link
              to="/pricing"
              className={`btn ${isLive ? 'btn-primary' : 'btn-outline-primary'} btn-sm`}
              style={{ padding: '6px 12px', fontSize: '11px', borderRadius: '999px', textDecoration: 'none' }}
              onClick={(e) => e.stopPropagation()}
            >
              {isLive ? 'Join' : 'View'} <ChevronRight size={14} style={{ marginLeft: '2px' }} />
            </Link>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
};

